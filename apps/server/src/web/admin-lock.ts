// One password per data volume. Sessions and unfinished challenges last at most one process.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import type { AdminRequest, Challenge } from '../shared/admin.ts'
import { makeChallenge } from './challenge.ts'

const record = z.object({ salt: z.hex().length(32), hash: z.hex().length(64) })
type RecordData = z.infer<typeof record>
function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  )
}

function save(file: string, value: string) {
  const temp = file + '.' + randomBytes(8).toString('hex')
  fs.writeFileSync(temp, value + '\n', { mode: 0o600, flag: 'wx' })
  fs.renameSync(temp, file)
}

function credentials(data: string) {
  fs.mkdirSync(data, { recursive: true })
  const file = path.join(data, 'admin-lock.json')
  const setup = path.join(data, 'admin-setup-code')
  let current: RecordData | undefined
  try {
    current = record.parse(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch (error) {
    // Only a missing file is an unlocked installation. Never silently discard a broken lock.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      throw Error('Cannot read the admin lock. Check admin-lock.json in the data volume.', { cause: error })
  }
  function issue() {
    const code = randomBytes(12).toString('hex')
    save(setup, code)
    return code
  }
  let code = current ? '' : issue()
  return {
    enabled: () => !!current,
    verifyCode: (input: string) => !!code && input === code,
    async matches(password: string) {
      return !!current && timingSafeEqual(await derive(password, current.salt), Buffer.from(current.hash, 'hex'))
    },
    async set(password: string, access: AbortSignal) {
      const salt = randomBytes(16).toString('hex')
      const next = { salt, hash: (await derive(password, salt)).toString('hex') }
      if (access.aborted) return false
      save(file, JSON.stringify(next))
      current = next
      code = ''
      // Once the hash is saved the code is invalid, even if cleanup fails.
      try {
        fs.unlinkSync(setup)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
          console.warn('Could not remove the expired admin setup code.')
      }
      return true
    },
    remove() {
      const fresh = issue()
      fs.unlinkSync(file)
      current = undefined
      code = fresh
    }
  }
}

const MINUTE = 60000
export const SESSION_MS = 12 * 60 * MINUTE
const THROTTLED = { status: 429, error: 'Too many attempts. Wait a minute and try again.' }
const DENIED = { status: 401, error: 'Sign in to manage this container.' }
type Reply = { status: number; error?: string; enabled?: boolean; challenge?: Challenge; token?: string }

// Count attempts before hashing, including invalid challenges. Bound both the address table and the total
// work across addresses. Never take the peer address from a client-supplied forwarding header.
function limiter(perPeer: number, total: number) {
  const times: number[] = []
  const peers = new Map<string, number[]>()
  return (peer: string, now: number) => {
    const recent = (peers.get(peer) ?? []).filter(time => time > now - MINUTE)
    while (times.length && times[0]! <= now - MINUTE) times.shift()
    if (times.length >= total || recent.length >= perPeer) return false
    for (const [key, list] of peers) if (list.at(-1)! <= now - MINUTE) peers.delete(key)
    times.push(now)
    peers.set(peer, [...recent, now])
    return true
  }
}

export function createAdminLock(data: string, now = Date.now, draw = makeChallenge) {
  const stored = credentials(data)
  const challenges = new Map<string, { answer: number[]; expires: number }>()
  const sessions = new Map<string, AbortController>()
  let open = new AbortController()
  let busy = false
  const signIn = limiter(6, 36)
  const manage = limiter(6, 36)
  const issue = limiter(24, 120)

  function revoke(token: string) {
    const session = sessions.get(token)
    sessions.delete(token)
    session?.abort()
  }
  function grant() {
    if (sessions.size >= 32) revoke(sessions.keys().next().value!)
    const token = randomBytes(32).toString('hex')
    const session = new AbortController()
    sessions.set(token, session)
    const timer = setTimeout(() => revoke(token), SESSION_MS)
    timer.unref()
    session.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
    return token
  }
  function access(token: string) {
    return stored.enabled() ? sessions.get(token)?.signal : open.signal
  }
  async function handle(request: AdminRequest, token: string, peer: string): Promise<Reply> {
    const { action } = request
    const enabled = stored.enabled()
    if (action === 'status') return access(token) ? { status: 200, enabled } : DENIED
    if (action === 'logout') {
      revoke(token)
      return { status: 200, token: '' }
    }
    const time = now()
    if (action === 'challenge') {
      if (!enabled) return { status: 409, error: 'The lock is off. Reload the page.' }
      if (!issue(peer, time)) return THROTTLED
      for (const [id, value] of challenges) if (value.expires <= time) challenges.delete(id)
      const { challenge, answer } = draw()
      challenges.set(challenge.id, { answer, expires: time + 2 * MINUTE })
      return { status: 200, challenge }
    }
    const session = access(token)
    if (action !== 'login' && !session) return DENIED
    if (action === 'setup' ? enabled : !enabled) return { status: 409, error: 'Admin lock changed. Reload the page.' }
    const attempt = action === 'login' ? signIn : manage
    if (!attempt(peer, time)) return THROTTLED
    if (busy) return { status: 503, error: 'Another sign-in is in progress. Try again shortly.' }
    busy = true
    try {
      if (action === 'login') {
        const challenge = challenges.get(request.id)
        challenges.delete(request.id)
        if (
          !challenge ||
          challenge.expires <= time ||
          !challenge.answer.every((n, i) => request.picks[i] === n) ||
          !(await stored.matches(request.password))
        )
          return { status: 403, error: 'Sign-in failed. Check the password and try a new challenge.' }
        return { status: 200, token: grant() }
      }
      if (action === 'setup') {
        if (!stored.verifyCode(request.code)) return { status: 403, error: 'Check the setup code on the Docker host.' }
      } else {
        if (!(await stored.matches(request.password))) return { status: 403, error: 'Check the current password.' }
        if (!access(token)) return DENIED
      }
      if (action === 'remove') stored.remove()
      else if (!session || !(await stored.set(request.next, session))) return DENIED
      challenges.clear()
      open.abort()
      open = new AbortController()
      for (const key of sessions.keys()) revoke(key)
      return { status: 200, enabled: stored.enabled(), token: stored.enabled() ? grant() : '' }
    } finally {
      busy = false
    }
  }
  return { handle, access }
}

export type AdminLock = ReturnType<typeof createAdminLock>
