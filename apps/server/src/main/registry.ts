// The server list at frag16.com: a listed server registers when it comes online and unregisters when it stops. The
// registry checks it from outside first, and every few minutes after, by asking for its status on the shared TCP port.
// game-port.ts answers while the server runs. packages/protocol/src/registry.ts defines the public contract.
import http from 'node:http'
import https from 'node:https'
import { modeOf } from '../shared/games.ts'
import type { GameMode } from '../shared/modes.ts'
import type { Listing, LogLevel, ServerState, Settings } from '../shared/types.ts'

export const DEFAULT_REGISTRY = 'https://frag16.com/api/servers'
export const STATUS_PATH = '/frag16/status'
/** How long to wait before trying again after the registry couldn't be reached, in turn, in minutes. */
export const RETRY_MINUTES = [1, 2, 5, 10]
/** How long to wait before checking again after the registry couldn't reach this server, in minutes. */
export const UNREACHABLE_RETRY_MINUTES = 10

/** What the status reply says, all of it public. */
export type Services = { servicePort?: number; fingerprints?: string[] }
export type Status = Services & {
  name: string
  map: string
  players: number
  bots: number
  slots: number
  mode: GameMode
  version: string
}

/** The registry's address from FRAG16_REGISTRY: unset is frag16.com's, `0` or empty turns listing there off. */
export function registryUrl(value: string | undefined): string | undefined {
  if (value === undefined) return DEFAULT_REGISTRY
  return value === '' || value === '0' ? undefined : value
}

/** The server's public status while it's online. */
export function statusOf(state: ServerState, settings: Settings, version: string): Status | undefined {
  if (state.status !== 'Online' || !state.map) return undefined
  return {
    name: (state.name || settings.name).slice(0, 64),
    map: state.map,
    players: state.players ?? 0,
    bots: state.bots ?? 0,
    slots: state.slots || settings.slots,
    mode: modeOf(settings),
    version: version.slice(0, 32)
  }
}

const NONCE = /^[A-Za-z0-9_-]{16,64}$/
const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/

/** The response to one request: the status with the nonce for a status request, otherwise a refusal. */
export function statusResponse(method: string, url: URL, status: Status | undefined): { code: number; body: string } {
  if (method !== 'GET' || url.pathname !== STATUS_PATH) return { code: 404, body: '{"error":"Not found."}' }
  const nonce = url.searchParams.get('nonce') ?? ''
  if (!NONCE.test(nonce)) return { code: 400, body: '{"error":"Send a nonce."}' }
  if (!status) return { code: 503, body: '{"error":"The server is not online."}' }
  return { code: 200, body: JSON.stringify({ nonce, ...status }) }
}

type Reply = { status: number; body: unknown }

/** One request to the registry, over IPv4: the registry lists the address the request comes from. */
export function send(method: 'POST' | 'DELETE', url: string, body?: unknown, token?: string, timeout = 10000) {
  return new Promise<Reply>((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body)
    const target = new URL(url)
    const request = (target.protocol === 'http:' ? http : https).request(
      target,
      {
        method,
        family: 4,
        timeout,
        headers: {
          'User-Agent': 'Frag16-Server',
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      },
      response => {
        let text = ''
        response.setEncoding('utf8')
        response.on('data', chunk => {
          if (text.length < 16384) text += chunk
        })
        response.on('end', () => {
          let parsed: unknown
          try {
            parsed = text ? JSON.parse(text) : undefined
          } catch {
            parsed = undefined
          }
          resolve({ status: response.statusCode ?? 0, body: parsed })
        })
      }
    )
    request.on('timeout', () => request.destroy(Error('The server list did not answer.')))
    request.on('error', reject)
    request.end(data)
  })
}

export type RegistryHost = {
  /** The registry's address; undefined turns listing there off. */
  url: string | undefined
  log: (message: string, level?: LogLevel) => void
  /** Called when what `listing()` or `address()` says changes. */
  changed?: () => void
}

const messageOf = (body: unknown): string | undefined =>
  body && typeof body === 'object' && 'message' in body && typeof body.message === 'string' ? body.message : undefined

/** Registers a listed server when it comes online, keeps it registered, and unregisters it when it stops. */
export function createRegistry(host: RegistryHost) {
  type Active = {
    port: number
    services?: () => Services
    registration?: { id: string; token: string }
    /** The public address the registry lists the server at. */
    address?: string
    timer?: ReturnType<typeof setTimeout>
    pending?: Promise<void>
    queued?: boolean
    attempt: number
    /** The last problem logged, so a retry that fails the same way stays quiet. */
    problem?: string
  }
  let active: Active | undefined
  let listing: Listing | undefined
  /** The last unregistering, so shutting down can wait for one already under way. */
  let leaving: Promise<void> = Promise.resolve()

  const set = (next: Listing | undefined) => {
    if (JSON.stringify(next) === JSON.stringify(listing)) return
    listing = next
    host.changed?.()
  }
  const later = (run: Active, minutes: number) => {
    clearTimeout(run.timer)
    run.timer = setTimeout(() => void register(run), minutes * 60000)
    run.timer.unref?.()
  }
  const problem = (run: Active, text: string, level: LogLevel = 'error') => {
    if (run.problem !== text) host.log(text, level)
    run.problem = text
  }

  // A successful POST replaces the deletion token. Only one may be in flight per game.
  function register(run: Active): Promise<void> {
    if (run.pending) {
      run.queued = true
      return run.pending
    }
    clearTimeout(run.timer)
    run.pending = post(run).finally(() => {
      run.pending = undefined
      if (run.queued && active === run) {
        run.queued = false
        return register(run)
      }
    })
    return run.pending
  }

  async function post(run: Active): Promise<void> {
    if (active !== run || !host.url) return
    try {
      const reply = await send('POST', host.url, { port: run.port, ...run.services?.() })
      const body = reply.body as { id?: unknown; token?: unknown; interval?: unknown; address?: unknown } | undefined
      if (reply.status === 201 && typeof body?.id === 'string' && typeof body.token === 'string') {
        const newlyListed = !run.registration || run.problem
        run.registration = { id: body.id, token: body.token }
        if (active !== run) return
        if (newlyListed) host.log('Listed on frag16.com/servers.', 'success')
        const address = typeof body.address === 'string' && IPV4.test(body.address) ? body.address : undefined
        if (address !== run.address) {
          run.address = address
          host.changed?.()
        }
        run.attempt = 0
        run.problem = undefined
        set({ status: 'listed', text: 'Listed on frag16.com' })
        later(run, (typeof body.interval === 'number' ? body.interval : 1800) / 60)
        return
      }
      if (active !== run) return
      const message = messageOf(reply.body) ?? `The server list answered ${reply.status}.`
      if (reply.status === 422) {
        problem(run, message)
        set({ status: 'problem', text: message })
        later(run, UNREACHABLE_RETRY_MINUTES)
      } else if (reply.status >= 500 || reply.status === 0) {
        throw Error(message)
      } else {
        // Refused for good (an IPv6-only network, too many servers on one address): until the next start.
        problem(run, `frag16.com refused the listing: ${message}`)
        set({ status: 'problem', text: message })
      }
    } catch {
      if (active !== run) return
      problem(run, "Couldn't reach frag16.com to list this server. Trying again.", 'info')
      set({ status: 'problem', text: "Can't reach frag16.com right now" })
      later(run, RETRY_MINUTES[Math.min(run.attempt++, RETRY_MINUTES.length - 1)] ?? 10)
    }
  }

  function offline(): Promise<void> {
    const run = active
    if (!run) return leaving
    active = undefined
    set(undefined)
    clearTimeout(run.timer)
    if (run.address) host.changed?.()
    const url = host.url
    leaving = Promise.resolve(run.pending).then(async () => {
      const registration = run.registration
      if (!registration || !url) return
      // If the last POST was still in flight, delete with its new token.
      await send('DELETE', `${url}/${registration.id}`, undefined, registration.token, 3000).catch(() => {})
    })
    return leaving
  }

  /** Lists the server, whose services port answers the registry's check, while it's online. */
  async function online(port: number, services?: () => Services): Promise<void> {
    if (!host.url || active?.port === port) return
    await offline()
    const run: Active = { port, services, attempt: 0 }
    active = run
    set({ status: 'checking', text: 'Checking with frag16.com…' })
    await register(run)
  }

  /** Says why the server can't be listed: another program holds the services port. */
  async function blocked(port: number): Promise<void> {
    if (!host.url || active?.port === port) return
    await offline()
    const run: Active = { port, attempt: 0 }
    active = run
    const text = `TCP port ${port} is in use, so frag16.com can't check this server.`
    problem(run, text)
    set({ status: 'problem', text })
  }

  return {
    online,
    refresh: () => {
      if (active && (active.registration || active.pending)) return register(active)
    },
    offline,
    blocked,
    /** The public address frag16.com lists the server at, once it has. */
    address: () => active?.address,
    /** What the window shows under Network while the server is listed. */
    listing: () => listing
  }
}
