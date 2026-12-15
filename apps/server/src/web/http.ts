// Frag16 Server's web server: the list of the container's servers at /, with its calls as POST /api/<channel> and its
// news as Server-Sent Events at /api/events; each server's page under /servers/<id>/, with that server's calls, events
// (its state, log lines, download progress and new snapshots) and, when the image has one, its play page (play.ts) at
// the same relative paths. Old links to /play/ go to the first server's play page. Node's own http module, no framework.
import type { EventEmitter } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import type { Duplex } from 'node:stream'
import { channels, fleetChannels } from '../shared/types.ts'
import type { Channel } from '../main/controller.ts'
import type { FleetChannel } from '../main/fleet.ts'
import type { PlayHost } from './play.ts'

/** The part of a server's controller the web server drives. */
export type ServerBackend = { handlers: Record<Channel, (arg: unknown) => unknown>; server: EventEmitter }

/** The part of the fleet the web server drives. */
export type FleetBackend = {
  handlers: Record<FleetChannel, (arg: unknown) => unknown>
  /** The list's news: `servers`, `refresh` and `progress`. */
  events: EventEmitter
  /** A server's backend, or undefined when there's no server with that id. */
  server(id: number): ServerBackend | undefined
  /** The first server on the list: old links to /play/ open its play page. */
  first(): number | undefined
}

/** The list page, and a server's page, in the page folder. */
export const LIST_PAGE = 'list.html'
export const SERVER_PAGE = 'index.html'
const SERVER_TOPICS = ['state', 'log', 'progress', 'refresh']
const FLEET_TOPICS = ['servers', 'refresh', 'progress']
const SERVER_PATH = /^\/servers\/([1-9]\d{0,2})(\/.*)?$/

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png'
}
const LIMIT = 64 * 1024
// The page may not be framed by another site, and responses are what they say they are.
const HEADERS = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-cache'
}

type Headers = http.IncomingHttpHeaders

/** A request a page on this server made, or one from a program, not one another site's page sent. */
export function sameOrigin(headers: Headers): boolean {
  const site = headers['sec-fetch-site']
  if (site) return site === 'same-origin' || site === 'none'
  if (!headers.origin) return true
  try {
    const { host } = new URL(headers.origin)
    // A reverse proxy may pass its own address as Host, and the browser's in X-Forwarded-Host.
    return host === headers.host || host === headers['x-forwarded-host']
  } catch {
    return false
  }
}

/** The file under `ui` a request path names (`index` for the folder itself), or undefined for one outside it. */
export function staticFile(ui: string, pathname: string, index = SERVER_PAGE): string | undefined {
  let name: string
  try {
    name = decodeURIComponent(pathname)
  } catch {
    return undefined
  }
  const file = path.resolve(ui, '.' + (name === '/' ? '/' + index : name))
  return file.startsWith(path.resolve(ui) + path.sep) ? file : undefined
}

/**
 * Where an old link to the play page (/play/…, from before the container ran several servers) goes: the same place in
 * server `id`'s play page, as a path relative to the old one, so it holds behind a reverse proxy under a sub-path.
 */
export function legacyPlay(pathname: string, id: number, search = ''): string {
  const rest = pathname === '/play' ? '/play/' : pathname
  return '../'.repeat(pathname.split('/').length - 2) + `servers/${id}${rest}${search}`
}

function send(res: http.ServerResponse, status: number, body: string | Buffer, type: string): void {
  res.writeHead(status, { ...HEADERS, 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) })
  res.end(body)
}

const json = (res: http.ServerResponse, status: number, value: unknown) =>
  send(res, status, JSON.stringify(value), 'application/json; charset=utf-8')

const text = (res: http.ServerResponse, status: number, body: string) =>
  send(res, status, body, 'text/plain; charset=utf-8')

function redirect(res: http.ServerResponse, location: string): void {
  res.writeHead(308, { ...HEADERS, Location: location })
  res.end()
}

async function body(req: http.IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > LIMIT) return undefined
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

type Handlers = Record<string, (arg: unknown) => unknown>

async function call(
  handlers: Handlers,
  names: readonly string[],
  req: http.IncomingMessage,
  res: http.ServerResponse,
  name: string
): Promise<void> {
  if (!names.includes(name)) return json(res, 404, { error: 'No such call.' })
  if (!sameOrigin(req.headers)) return json(res, 403, { error: "Calls come from this server's own page." })
  if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'Send JSON.' })
  const text = await body(req)
  if (text === undefined) return json(res, 413, { error: 'Too large.' })
  let arg: unknown
  try {
    arg = text ? (JSON.parse(text) as { arg?: unknown }).arg : undefined
  } catch {
    return json(res, 400, { error: 'Send JSON.' })
  }
  try {
    // Like the desktop app's IPC: a refused call is a result with an error, which the page shows.
    json(res, 200, { result: (await handlers[name]!(arg)) ?? null })
  } catch (error) {
    json(res, 200, { error: error instanceof Error ? error.message : String(error) })
  }
}

/** The pages listening to each emitter, with one listener for each topic however many pages listen. */
function createStreams() {
  type Group = { clients: Set<http.ServerResponse>; listeners: [string, (data: unknown) => void][] }
  const groups = new Map<EventEmitter, Group>()
  return {
    /** Adds a page's stream to `emitter`'s topics; returns what takes it off again. */
    join(emitter: EventEmitter, topics: readonly string[], res: http.ServerResponse): () => void {
      let group = groups.get(emitter)
      if (!group) {
        const clients = new Set<http.ServerResponse>()
        const listeners = topics.map(topic => {
          const listener = (data: unknown) => {
            const frame = `event: ${topic}\ndata: ${JSON.stringify(data)}\n\n`
            for (const client of clients) client.write(frame)
          }
          emitter.on(topic, listener)
          return [topic, listener] as [string, (data: unknown) => void]
        })
        group = { clients, listeners }
        groups.set(emitter, group)
      }
      const joined = group
      joined.clients.add(res)
      return () => {
        joined.clients.delete(res)
        if (joined.clients.size || groups.get(emitter) !== joined) return
        for (const [topic, listener] of joined.listeners) emitter.off(topic, listener)
        groups.delete(emitter)
      }
    },
    clients: () => [...groups.values()].flatMap(group => [...group.clients]),
    close() {
      for (const [emitter, group] of groups) {
        for (const [topic, listener] of group.listeners) emitter.off(topic, listener)
        for (const client of group.clients) client.end()
      }
      groups.clear()
    }
  }
}

type Scope = {
  handlers: Handlers
  names: readonly string[]
  emitter: EventEmitter
  topics: readonly string[]
  /** This scope's page, in the page folder, and the other's, which it doesn't serve. */
  page: string
  other: string
  play?: PlayHost
}

export function createWebServer(fleet: FleetBackend, ui: string, play?: (id: number) => PlayHost | undefined) {
  const streams = createStreams()
  // Proxies close a quiet connection; a comment every 25 seconds keeps the streams open.
  const beat = setInterval(() => {
    for (const client of streams.clients()) client.write(': keep-alive\n\n')
  }, 25000)
  beat.unref()

  const list: Scope = {
    handlers: fleet.handlers,
    names: fleetChannels,
    emitter: fleet.events,
    topics: FLEET_TOPICS,
    page: LIST_PAGE,
    other: SERVER_PAGE
  }

  /** Answers a request within a scope: the list, or one server, `pathname` being the part after its own path. */
  function answer(
    scope: Scope,
    req: http.IncomingMessage,
    res: http.ServerResponse,
    pathname: string,
    query: URLSearchParams
  ) {
    if (pathname === '/api/events' && req.method === 'GET') {
      if (!sameOrigin(req.headers)) return json(res, 403, { error: "Events go to this server's own page." })
      // nginx holds a proxied response back until its buffer fills, which would stall the events; this turns that off.
      res.writeHead(200, {
        ...HEADERS,
        'Content-Type': 'text/event-stream; charset=utf-8',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      })
      res.write('retry: 2000\n\n')
      const leave = streams.join(scope.emitter, scope.topics, res)
      req.on('close', leave)
      return
    }
    if (pathname.startsWith('/api/')) {
      if (req.method !== 'POST') return json(res, 405, { error: 'Use POST.' })
      call(scope.handlers, scope.names, req, res, pathname.slice(5)).catch(() => {
        if (!res.headersSent) json(res, 500, { error: 'Failed.' })
      })
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return text(res, 405, 'Method not allowed')
    if (scope.play && pathname === '/play') return redirect(res, 'play/')
    if (scope.play && pathname.startsWith('/play/'))
      return scope.play.request(req, res, pathname.slice('/play/'.length), query)
    const file = staticFile(ui, pathname, scope.page)
    if (!file || path.basename(file) === scope.other || !fs.statSync(file, { throwIfNoEntry: false })?.isFile())
      return text(res, 404, 'Not found')
    send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] ?? 'application/octet-stream')
  }

  /** The server a path under /servers/ names, with the rest of the path, or undefined for none. */
  function serverScope(pathname: string): { id: number; rest: string | undefined; scope?: Scope } | undefined {
    const match = SERVER_PATH.exec(pathname)
    if (!match) return undefined
    const id = Number(match[1])
    const backend = fleet.server(id)
    const scope = backend && {
      handlers: backend.handlers,
      names: channels,
      emitter: backend.server,
      topics: SERVER_TOPICS,
      page: SERVER_PAGE,
      other: LIST_PAGE,
      play: play?.(id)
    }
    return { id, rest: match[2], scope }
  }

  const server = http.createServer((req, res) => {
    const { pathname, search, searchParams } = new URL(req.url ?? '/', 'http://frag16')
    const target = serverScope(pathname)
    if (target) {
      if (!target.scope) return text(res, 404, 'No such server')
      if (target.rest === undefined) return redirect(res, `${target.id}/${search}`)
      return answer(target.scope, req, res, target.rest, searchParams)
    }
    if (pathname === '/play' || pathname.startsWith('/play/')) {
      const first = fleet.first()
      if (first === undefined || !play?.(first)) return text(res, 404, 'Not found')
      return redirect(res, legacyPlay(pathname, first, search))
    }
    answer(list, req, res, pathname, searchParams)
  })
  // The play page's game reaches its server over a WebSocket, which only this server's own page may open.
  server.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    const target = serverScope(new URL(req.url ?? '/', 'http://frag16').pathname)
    const host = target?.scope?.play
    if (host && target.rest === '/play/socket' && sameOrigin(req.headers)) return host.upgrade(req, socket, head)
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
  })
  server.on('close', () => {
    clearInterval(beat)
    streams.close()
  })
  return server
}
