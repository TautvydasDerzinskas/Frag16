// The server list at frag16.com: a listed server registers when it comes online and unregisters when it stops. The
// registry checks it from outside first, and every few minutes after, by asking for its status over TCP on the game
// port's number (Cloudflare's Workers can't send UDP), so this also answers that one request while the server runs.
// The contract is `packages/protocol/src/registry.ts`; this side has no dependencies, so it keeps its own types.
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import type { Listing, LogLevel, ServerState, Settings } from '../shared/types.ts'

export const DEFAULT_REGISTRY = 'https://frag16.com/api/servers'
export const STATUS_PATH = '/frag16/status'
/** How long to wait before trying again after the registry couldn't be reached, in turn, in minutes. */
export const RETRY_MINUTES = [1, 2, 5, 10]
/** How long to wait before checking again after the registry couldn't reach this server, in minutes. */
export const UNREACHABLE_RETRY_MINUTES = 10

/**
 * The game modes this server reports, by the ids frag16.com knows them by (`GAME_MODES` in packages/protocol). Released
 * servers send them, so an id is never renamed; a new mode goes at the end, there first.
 */
export const GAME_MODES = ['classic', 'zombie', 'war3'] as const
export type GameMode = (typeof GAME_MODES)[number]
/** The plugins that make a server a game mode (the catalog's tier 1), with that mode. A server with none is classic. */
export const MODE_PLUGINS: Readonly<Record<string, Exclude<GameMode, 'classic'>>> = {
  zombie_plague: 'zombie',
  war3ft: 'war3'
}

/** What the status reply says, all of it public. */
export type Status = {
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

/** The mode a server runs: its game mode plugin's, when AMX Mod X runs one. Settings allow one at most. */
export function modeOf(settings: Pick<Settings, 'amxx'>): GameMode {
  if (!settings.amxx.enabled) return 'classic'
  return settings.amxx.plugins.map(id => MODE_PLUGINS[id]).find(mode => mode !== undefined) ?? 'classic'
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

/** The response to one request line: the status with the nonce for a status request, otherwise a refusal. */
export function statusResponse(requestLine: string, status: Status | undefined): { code: number; body: string } {
  const match = /^GET (\/\S*) HTTP\/1\.[01]$/.exec(requestLine)
  const url = match?.[1] ? new URL(match[1], 'http://status') : undefined
  if (!url || url.pathname !== STATUS_PATH) return { code: 404, body: '{"error":"Not found."}' }
  const nonce = url.searchParams.get('nonce') ?? ''
  if (!NONCE.test(nonce)) return { code: 400, body: '{"error":"Send a nonce."}' }
  if (!status) return { code: 503, body: '{"error":"The server is not online."}' }
  return { code: 200, body: JSON.stringify({ nonce, ...status }) }
}

const REASONS: Record<number, string> = { 200: 'OK', 400: 'Bad Request', 404: 'Not Found', 503: 'Service Unavailable' }
/** A request line and headers fit in this; anything longer isn't the registry. */
const MAX_REQUEST = 2048

/** Answers status requests on TCP `port`. Resolves once it listens; rejects if it can't (the port is taken). */
export function listenForStatus(port: number, status: () => Status | undefined, host = '0.0.0.0'): Promise<net.Server> {
  const server = net.createServer(socket => {
    let head = ''
    socket.setTimeout(3000, () => socket.destroy())
    socket.on('error', () => socket.destroy())
    socket.on('data', chunk => {
      head += chunk.toString('latin1')
      const end = head.indexOf('\r\n\r\n')
      if (end < 0 && head.length < MAX_REQUEST) return
      socket.removeAllListeners('data')
      const { code, body } = statusResponse(head.slice(0, head.indexOf('\r\n')), status())
      socket.end(
        `HTTP/1.1 ${code} ${REASONS[code]}\r\nContent-Type: application/json\r\n` +
          `Content-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`
      )
    })
  })
  server.maxConnections = 16
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      server.off('error', reject)
      resolve(server)
    })
  })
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
  /** The status to answer with, while the server is online. */
  status: () => Status | undefined
  /** Called when what `listing()` says changes. */
  changed?: () => void
  /** For tests: the address the status reply listens on. */
  listenHost?: string
}

const messageOf = (body: unknown): string | undefined =>
  body && typeof body === 'object' && 'message' in body && typeof body.message === 'string' ? body.message : undefined

/** Registers a listed server when it comes online, keeps it registered, and unregisters it when it stops. */
export function createRegistry(host: RegistryHost) {
  type Active = {
    port: number
    listener?: net.Server
    registration?: { id: string; token: string }
    timer?: ReturnType<typeof setTimeout>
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

  async function register(run: Active): Promise<void> {
    if (active !== run || !host.url) return
    try {
      const reply = await send('POST', host.url, { port: run.port })
      if (active !== run) return
      const body = reply.body as { id?: unknown; token?: unknown; interval?: unknown } | undefined
      if (reply.status === 201 && typeof body?.id === 'string' && typeof body.token === 'string') {
        if (!run.registration || run.problem) host.log('Listed on frag16.com/servers.', 'success')
        run.registration = { id: body.id, token: body.token }
        run.attempt = 0
        run.problem = undefined
        set({ status: 'listed', text: 'Listed on frag16.com' })
        later(run, (typeof body.interval === 'number' ? body.interval : 1800) / 60)
        return
      }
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
    run.listener?.close()
    const registration = run.registration
    const url = host.url
    if (!registration || !url) return leaving
    leaving = send('DELETE', `${url}/${registration.id}`, undefined, registration.token, 3000).then(
      () => {},
      // The registry drops it after its next checks fail.
      () => {}
    )
    return leaving
  }

  async function online(port: number): Promise<void> {
    if (!host.url || active?.port === port) return
    await offline()
    const run: Active = { port, attempt: 0 }
    active = run
    set({ status: 'checking', text: 'Checking with frag16.com…' })
    try {
      run.listener = await listenForStatus(port, host.status, host.listenHost)
    } catch {
      if (active !== run) return
      const text = `TCP port ${port} is in use, so frag16.com can't check this server.`
      problem(run, text)
      set({ status: 'problem', text })
      return
    }
    if (active !== run) {
      run.listener.close()
      return
    }
    await register(run)
  }

  return {
    online,
    offline,
    /** What the window shows under Network while the server is listed. */
    listing: () => listing
  }
}
