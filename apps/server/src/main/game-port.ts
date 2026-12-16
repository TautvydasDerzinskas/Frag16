// Registry status, file lists and FastDL. A shared listener selects the game by its URL prefix.
import fs from 'node:fs'
import http from 'node:http'
import { FILES_PATH, type ServerFiles } from './client-files.ts'
import { STATUS_PATH, type Status, statusResponse } from './registry.ts'

export type GamePortHandlers = {
  /** The status frag16.com's check reads, while the server is online. */
  status: () => Status | undefined
  /** The file behind a download request's path (still URL-encoded), when it's one players may download. */
  file: (pathname: string) => string | undefined
  /** The server's own files for players' games (client-files.ts), while it's online, for Frag16's game client. */
  files?: () => Promise<ServerFiles> | undefined
}

/** Connections at once: a few for each player downloading, and the registry's check. */
const MAX_CONNECTIONS = 64
/** A connection that sends and takes nothing for this long is closed. */
const IDLE_MS = 30000

function reply(response: http.ServerResponse, code: number, body: string): void {
  response.writeHead(code, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
    Connection: 'close'
  })
  response.end(body)
}

function answer(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  handlers: GamePortHandlers | Map<number, GamePortHandlers>
): void {
  const method = request.method ?? ''
  let url: URL
  try {
    url = new URL(request.url ?? '/', 'http://game-port')
  } catch {
    reply(response, 400, '{"error":"Bad request."}')
    return
  }
  if (handlers instanceof Map) {
    const route = /^\/servers\/([1-9]\d{3,4})(\/.*)$/.exec(url.pathname)
    const game = route && handlers.get(Number(route[1]))
    if (!game) return reply(response, 404, '{"error":"Not found."}')
    handlers = game
    url.pathname = route?.[2] ?? '/'
  }
  if (url.pathname === STATUS_PATH) {
    const { code, body } = statusResponse(method, url, handlers.status())
    reply(response, code, body)
    return
  }
  if (url.pathname === FILES_PATH) {
    const listing = method === 'GET' ? handlers.files?.() : undefined
    if (!listing) {
      reply(
        response,
        method === 'GET' ? 503 : 404,
        method === 'GET' ? '{"error":"The server is not online."}' : '{"error":"Not found."}'
      )
      return
    }
    listing.then(
      files => reply(response, 200, JSON.stringify(files)),
      () => reply(response, 500, '{"error":"Could not list the files."}')
    )
    return
  }
  const file = method === 'GET' || method === 'HEAD' ? handlers.file(url.pathname) : undefined
  const size = file && fs.statSync(file, { throwIfNoEntry: false })?.size
  if (!file || size === undefined) {
    reply(response, 404, '{"error":"Not found."}')
    return
  }
  response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': size })
  if (method === 'HEAD') {
    response.end()
    return
  }
  fs.createReadStream(file)
    .on('error', () => response.destroy())
    .pipe(response)
}

/** Answers the registry's check and players' downloads on TCP `port`. Rejects if it can't listen (the port is taken). */
export function listenOnGamePort(
  port: number,
  handlers: GamePortHandlers | Map<number, GamePortHandlers>,
  host = '0.0.0.0'
): Promise<http.Server> {
  const server = http.createServer(
    {
      maxHeaderSize: 4096,
      headersTimeout: 5000,
      requestTimeout: 10000,
      keepAliveTimeout: 5000,
      // A game's downloader may leave it out; there is only one site here.
      requireHostHeader: false
    },
    (request, response) => answer(request, response, handlers)
  )
  server.maxConnections = handlers instanceof Map ? MAX_CONNECTIONS * 8 : MAX_CONNECTIONS
  server.setTimeout(IDLE_MS, socket => socket.destroy())
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      server.off('error', reject)
      resolve(server)
    })
  })
}

/** Keeps the game port's listener open while the server is online, on the port and network it runs on. */
export function createGamePort(handlers: GamePortHandlers) {
  type Open = { port: number; host: string; listening: Promise<http.Server | undefined> }
  let current: Open | undefined

  /** Closes the listener `open` started, once it listens. */
  async function shut(open: Open | undefined): Promise<void> {
    const server = await open?.listening
    if (!server) return
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }

  function close(): Promise<void> {
    const open = current
    current = undefined
    return shut(open)
  }

  /** Listens on `port` at `host`, after closing any other, and says whether it does: another program may hold it. */
  async function open(port: number, host: string): Promise<boolean> {
    if (current?.port !== port || current.host !== host) {
      const previous = current
      const next: Open = {
        port,
        host,
        listening: shut(previous)
          .then(() => listenOnGamePort(port, handlers, host))
          .catch(() => {
            // So the next call tries again.
            if (current === next) current = undefined
            return undefined
          })
      }
      current = next
    }
    const trying = current
    const server = await trying.listening
    // Closed meanwhile, which closed what it opened.
    return current === trying && server !== undefined
  }

  return { open, close }
}
