// Frag16 Server's web server: the renderer's files, the controller's channels as POST /api/<channel>, the server's
// state, log lines, download progress and new snapshots as Server-Sent Events at /api/events, and the play page at
// /play/ when the image has one (play.ts). Node's own http module, no framework.
import type { EventEmitter } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import type { Duplex } from 'node:stream'
import { channels } from '../shared/types.ts'
import type { Channel } from '../main/controller.ts'
import type { PlayHost } from './play.ts'

/** The part of the controller the web server drives. */
export type Backend = { handlers: Record<Channel, (arg: unknown) => unknown>; server: EventEmitter }

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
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

/** The file under `ui` a request path names, or undefined for one outside it. */
export function staticFile(ui: string, pathname: string): string | undefined {
  let name: string
  try {
    name = decodeURIComponent(pathname)
  } catch {
    return undefined
  }
  const file = path.resolve(ui, '.' + (name === '/' ? '/index.html' : name))
  return file.startsWith(path.resolve(ui) + path.sep) ? file : undefined
}

function send(res: http.ServerResponse, status: number, body: string | Buffer, type: string): void {
  res.writeHead(status, { ...HEADERS, 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) })
  res.end(body)
}

const json = (res: http.ServerResponse, status: number, value: unknown) =>
  send(res, status, JSON.stringify(value), 'application/json; charset=utf-8')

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

async function call(
  backend: Backend,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  name: string
): Promise<void> {
  if (!(channels as readonly string[]).includes(name)) return json(res, 404, { error: 'No such call.' })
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
    json(res, 200, { result: (await backend.handlers[name as Channel](arg)) ?? null })
  } catch (error) {
    json(res, 200, { error: error instanceof Error ? error.message : String(error) })
  }
}

export function createWebServer(backend: Backend, ui: string, play?: PlayHost): http.Server {
  const clients = new Set<http.ServerResponse>()
  const broadcast = (topic: string) => (data: unknown) => {
    const frame = `event: ${topic}\ndata: ${JSON.stringify(data)}\n\n`
    for (const client of clients) client.write(frame)
  }
  const listeners = (['state', 'log', 'progress', 'refresh'] as const).map(topic => [topic, broadcast(topic)] as const)
  for (const [topic, listener] of listeners) backend.server.on(topic, listener)
  // Proxies close a quiet connection; a comment every 25 seconds keeps the stream open.
  const beat = setInterval(() => {
    for (const client of clients) client.write(': keep-alive\n\n')
  }, 25000)
  beat.unref()

  const server = http.createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url ?? '/', 'http://frag16')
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
      clients.add(res)
      req.on('close', () => clients.delete(res))
      return
    }
    if (pathname.startsWith('/api/')) {
      if (req.method !== 'POST') return json(res, 405, { error: 'Use POST.' })
      call(backend, req, res, pathname.slice(5)).catch(() => {
        if (!res.headersSent) json(res, 500, { error: 'Failed.' })
      })
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD')
      return send(res, 405, 'Method not allowed', 'text/plain; charset=utf-8')
    if (play && pathname === '/play') {
      res.writeHead(308, { ...HEADERS, Location: '/play/' })
      return res.end()
    }
    if (play && pathname.startsWith('/play/'))
      return play.request(req, res, pathname.slice('/play/'.length), searchParams)
    const file = staticFile(ui, pathname)
    if (!file || !fs.statSync(file, { throwIfNoEntry: false })?.isFile())
      return send(res, 404, 'Not found', 'text/plain; charset=utf-8')
    send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] ?? 'application/octet-stream')
  })
  // The play page's game reaches the server over a WebSocket, which only this server's own page may open.
  server.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    const { pathname } = new URL(req.url ?? '/', 'http://frag16')
    if (play && pathname === '/play/socket' && sameOrigin(req.headers)) return play.upgrade(req, socket, head)
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
  })
  server.on('close', () => {
    clearInterval(beat)
    for (const [topic, listener] of listeners) backend.server.off(topic, listener)
    for (const client of clients) client.end()
  })
  return server
}
