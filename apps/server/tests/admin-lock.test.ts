import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { createAdminLock, SESSION_MS } from '../src/web/admin-lock.ts'
import { makeChallenge } from '../src/web/challenge.ts'
import { adminRequest, challengeSchema } from '../src/shared/admin.ts'

const password = 'private test password'
function fixture(t: TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-lock-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  let now = 0
  let answer: number[] = []
  const lock = createAdminLock(
    dir,
    () => now,
    () => {
      const result = makeChallenge()
      answer = result.answer
      return result
    }
  )
  const code = () => fs.readFileSync(path.join(dir, 'admin-setup-code'), 'utf8').trim()
  const setup = () => lock.handle({ action: 'setup', code: code(), next: password }, '', 'host')
  async function login() {
    const { challenge } = await lock.handle({ action: 'challenge' }, '', 'browser')
    assert.ok(challenge)
    assert.equal('answer' in challenge, false)
    assert.equal(new Set(answer).size, 2)
    assert.equal(new Set(challenge.prompt).size, 2)
    assert.ok(challengeSchema.safeParse(challenge).success)
    return { action: 'login', id: challenge.id, picks: answer, password } as const
  }
  return { dir, lock, code, setup, login, advance: (ms: number) => (now += ms) }
}

test('only the host code can enable the lock and only the password hash persists', async t => {
  const { dir, lock, code, setup } = fixture(t)
  const open = lock.access('')
  assert.ok(open)
  const first = code()
  assert.equal((await lock.handle({ action: 'setup', code: 'invalid', next: password }, '', 'host')).status, 403)
  const { token } = await setup()
  assert.ok(token && lock.access(token))
  assert.equal(open.aborted, true)
  assert.equal(lock.access(''), undefined)
  assert.throws(code)
  assert.equal(
    (await lock.handle({ action: 'setup', code: first, next: 'replacement password' }, '', 'host')).status,
    401
  )
  const file = path.join(dir, 'admin-lock.json')
  const saved = fs.readFileSync(file, 'utf8')
  for (const secret of [password, token, first]) assert.equal(saved.includes(secret), false)
  const restarted = createAdminLock(dir)
  assert.equal(restarted.access(token), undefined)
  assert.equal(restarted.access(''), undefined)
  fs.writeFileSync(file, '{}')
  assert.throws(() => createAdminLock(dir), /Cannot read the admin lock/)
})

test('the password and a fresh, correctly ordered pair are both necessary on every login', async t => {
  const { lock, setup, login, advance } = fixture(t)
  await setup()
  const attempt = await login()
  assert.equal((await lock.handle({ ...attempt, picks: attempt.picks.toReversed() }, '', 'browser')).status, 403)
  assert.equal((await lock.handle(attempt, '', 'browser')).status, 403, 'wrong answers consume the challenge')
  const expired = await login()
  advance(120000)
  assert.equal((await lock.handle(expired, '', 'browser')).status, 403)
  assert.equal((await lock.handle({ ...(await login()), password: 'wrong' }, '', 'browser')).status, 403)
  const good = await login()
  const { token } = await lock.handle(good, '', 'browser')
  assert.ok(token && lock.access(token))
  assert.equal((await lock.handle(good, '', 'browser')).status, 403, 'no replay after success')
  const signal = lock.access(token)!
  await lock.handle({ action: 'logout' }, token, 'browser')
  assert.equal(signal.aborted, true)
  assert.equal(lock.access(token), undefined)
})

test('change and removal require reauthentication, revoke other sessions and rotate the setup code', async t => {
  const { dir, lock, code, setup, login } = fixture(t)
  const old = code()
  const { token } = await setup()
  assert.ok(token)
  const { token: other } = await lock.handle(await login(), '', 'browser')
  assert.ok(other)
  const next = 'new private password'
  assert.equal((await lock.handle({ action: 'change', password: 'incorrect', next }, token, 'host')).status, 403)
  assert.equal((await lock.handle({ action: 'remove', password }, '', 'visitor')).status, 401)
  const stale = await login()
  const changed = await lock.handle({ action: 'change', password, next }, token, 'host')
  assert.ok(changed.token && lock.access(changed.token))
  for (const session of [token, other]) assert.equal(lock.access(session), undefined)
  assert.equal((await lock.handle({ ...stale, password: next }, '', 'browser')).status, 403)
  assert.equal((await lock.handle(await login(), '', 'browser')).status, 403)
  assert.equal((await lock.handle({ action: 'remove', password }, changed.token, 'host')).status, 403)
  assert.equal((await lock.handle({ action: 'remove', password: next }, changed.token, 'host')).status, 200)
  assert.ok(lock.access(''))
  assert.notEqual(code(), old)
  assert.ok(createAdminLock(dir).access(''))
})

test('rate limits bound guesses and challenge issuance, including across many peers', async t => {
  const { lock, setup, advance } = fixture(t)
  await setup()
  const bad = { action: 'login' as const, id: 'missing', picks: [0, 1], password }
  for (let n = 0; n < 6; n++) assert.equal((await lock.handle(bad, '', 'bot')).status, 403)
  assert.equal((await lock.handle(bad, '', 'bot')).status, 429)
  for (let n = 0; n < 30; n++) await lock.handle(bad, '', String(n))
  assert.equal((await lock.handle(bad, '', 'fresh')).status, 429)
  for (let n = 0; n < 24; n++) assert.equal((await lock.handle({ action: 'challenge' }, '', 'bot')).status, 200)
  assert.equal((await lock.handle({ action: 'challenge' }, '', 'bot')).status, 429)
  advance(60001)
  assert.equal((await lock.handle(bad, '', 'bot')).status, 403)
  assert.equal((await lock.handle({ action: 'challenge' }, '', 'bot')).status, 200)
})

test('expiry ends an existing session without another request', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { lock, setup } = fixture(t)
  const { token } = await setup()
  assert.ok(token)
  const signal = lock.access(token)!
  t.mock.timers.tick(SESSION_MS)
  assert.equal(signal.aborted, true)
  assert.equal(lock.access(token), undefined)
})

test('admin request validation rejects short passwords and malformed guesses', () => {
  for (const next of ['short', '             ', 5, 'x'.repeat(257)])
    assert.equal(adminRequest.safeParse({ action: 'setup', code: '1234', next }).success, false)
  for (const picks of [[], [1], [2, 3, 4], ['1', '2'], [0, 8], [-1, 0]])
    assert.equal(adminRequest.safeParse({ action: 'login', password, id: 'id', picks }).success, false)
})
