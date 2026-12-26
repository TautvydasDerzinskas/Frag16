import { randomBytes } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { open } from 'node:fs/promises'
import type { WebTransportSession } from '@fails-components/webtransport'
import type { localAccess } from './local-play.ts'
import type { Content } from './web-content.ts'
import type { Identity } from './certificate.ts'
import { isOwnAddress } from '../games/cs16/local-host.ts'
import { createLinkLimits, tokenBucket } from '../../../play/src/server/limits.ts'
import { assembler, fragments } from '../../../../packages/protocol/src/webPackets.ts'
import {
  requestReceiver,
  LANES,
  lengthPrefix,
  MISSING,
  transferTimer
} from '../../../../packages/protocol/src/webFiles.ts'

/** Bound disk reads and pending writes across the whole fleet. */
export function transferQueue(max: number, timeoutMs?: number) {
  const queue: (() => void)[] = []
  let available = max
  return async (work: (progress: () => void) => Promise<void>) => {
    if (available) available--
    else await new Promise<void>(resolve => queue.push(resolve))
    const stalled = Promise.withResolvers<never>()
    const idle = transferTimer(() => stalled.reject(Error('Web play download timed out')), timeoutMs)
    try {
      await Promise.race([work(idle.progress), stalled.promise])
    } finally {
      idle.stop()
      const next = queue.shift()
      if (next) next()
      else available++
    }
  }
}
type Transfer = ReturnType<typeof transferQueue>
// Keep the prefix and body on the same open file, even if a map pack replaces the path.
export async function sendFile(
  file: string,
  writer: Pick<WritableStreamDefaultWriter<Uint8Array>, 'write'>,
  progress: () => void
) {
  const handle = await open(file, 'r')
  try {
    const { size } = await handle.stat()
    if (size >= MISSING) throw Error('File too large for web play')
    await writer.write(lengthPrefix(size))
    progress()
    if (!size) return
    let remaining = size
    for await (const chunk of handle.createReadStream({ end: size - 1, autoClose: false })) {
      remaining -= chunk.length
      await writer.write(chunk)
      progress()
    }
    if (remaining) throw Error('File truncated during download')
  } finally {
    await handle.close()
  }
}

async function serve(
  reply: Content,
  writer: WritableStreamDefaultWriter<Uint8Array>,
  path: string,
  progress: () => void
) {
  const url = new URL('/' + path, 'http://local')
  const result = await reply(url.pathname.slice(1), url.search)
  if (result.kind === 'missing') {
    await writer.write(lengthPrefix(MISSING))
  } else if (result.kind === 'file') {
    await sendFile(result.file, writer, progress)
  } else {
    const body = result.kind === 'json' ? Buffer.from(JSON.stringify(result.body)) : result.data
    await writer.write(lengthPrefix(body.length))
    progress()
    if (body.length) await writer.write(body)
  }
}

async function downloads(session: WebTransportSession, reply: Content, transfer: Transfer) {
  const receive = requestReceiver()
  const lanes = await Promise.all(
    Array.from({ length: LANES }, async (_, index) => {
      const stream = await session.createUnidirectionalStream({ sendGroup: null, waitUntilAvailable: true })
      const writer = stream.getWriter()
      await writer.write(Uint8Array.of(index))
      return { writer, pending: Promise.resolve(), queued: 0 }
    })
  )
  return (data: Uint8Array) => {
    const request = receive(data)
    if (!request) return
    const lane = lanes[request.index]!
    // The browser can finish a file before Node reports the previous write flushed.
    if (++lane.queued > 2) throw Error('Too many pending requests')
    lane.pending = lane.pending
      .then(() =>
        transfer(async progress => {
          if (session.state === 'connected') {
            await Promise.race([session.closed, serve(reply, lane.writer, request.path, progress)])
          }
        })
      )
      .catch(() => session.close())
      .finally(() => {
        lane.queued--
      })
  }
}

export async function play(
  session: WebTransportSession,
  port: number,
  reply: Content | undefined,
  transfer: Transfer,
  game: Game
) {
  // A local page already serves its content. Only public site sessions need file streams.
  const download = reply && (await downloads(session, reply, transfer))
  const udp = createSocket('udp4')
  let sent = 0
  const unpack = assembler()
  const writer = session.datagrams.createWritable().getWriter()
  const reader = session.datagrams.readable.getReader()
  const requests = tokenBucket(500, 1000)
  const limit = tokenBucket(250, 500)
  const close = () => session.close()
  let released = false
  let unlink: (() => void) | undefined
  function release() {
    if (!released) {
      released = true
      udp.close()
      unlink?.()
    }
  }
  udp.on('error', close)
  udp.on('message', data => {
    for (const part of fragments(data, ++sent)) void writer.write(part).catch(close)
  })
  try {
    await new Promise<void>((resolve, reject) => {
      udp.once('error', reject)
      udp.connect(port, '127.0.0.1', resolve)
    })
    // The game must know this port is a web player's before it sees a packet from it: from 127.0.0.1, it would
    // otherwise take them for the host's own computer. If it can't be told, the session is refused.
    if (game.link) {
      const { peerAddress } = session as WebTransportSession & { peerAddress?: string }
      unlink = game.link(udp.address().port, !!game.own && isOwnAddress(peerAddress, game.own()))
    }
    void session.closed.then(release, release)
    for (;;) {
      const next = await reader.read()
      if (next.done) break
      if (next.value[3] === 0) {
        if (download && requests.take()) download(next.value)
        continue
      }
      if (!limit.take()) continue
      const packet = unpack(next.value)
      if (packet) {
        udp.send(packet)
      }
    }
  } finally {
    release()
  }
}

export type Game = {
  content?: Content
  local?: ReturnType<typeof localAccess>
  sessions: Set<WebTransportSession>
  /** This computer's addresses now, to tell the host's own browser from other web players. */
  own?: () => ReadonlySet<string>
  /**
   * Records a web player's local UDP port (and whether their browser is on this computer) for the game's admin plugin,
   * before any packet is forwarded, and returns the call that forgets it. Throws when it can't, which refuses the
   * session.
   */
  link?: (localPort: number, host: boolean) => () => void
}

export function playRoute(header: Record<string, string>, origin: string, games: Map<number, Game>) {
  const match = /^\/servers\/([1-9]\d{3,4})\/play(?:\/([^/]+))?$/.exec(header[':path'] ?? '')
  if (!match || !header.origin) return
  const port = Number(match[1])
  const game = games.get(port)
  if (!game || game.sessions.size >= 40) return
  const ticket = match[2]
  if (ticket) {
    if (game.local?.accepts(header.origin, ticket)) return { game, port, content: undefined }
  } else if (header.origin === origin && game.content) return { game, port, content: game.content }
}

export async function listenForPlay(
  port: number,
  host: string,
  origin: string,
  games: Map<number, Game>,
  identity: Identity,
  changed?: (active: number) => void
) {
  const { Http3Server } = await import('@fails-components/webtransport')
  const server = new Http3Server({
    host,
    port,
    defaultDatagramsReadableMode: 'bytes',
    quicheNodeSocketOptions: { type: 'udp4', reuseAddr: false },
    secret: randomBytes(32).toString('hex'),
    cert: identity.cert,
    privKey: identity.privKey
  })
  const transfer = transferQueue(8)
  const limits = createLinkLimits({ total: 320, perAddress: 40 })
  const route = (header: Record<string, string>) => playRoute(header, origin, games)
  server.setRequestCallback(async ({ header }: { header: Record<string, string> }) => ({
    status: route(header) ? 200 : 403,
    path: '/play'
  }))
  const reader = server.sessionStream('/play').getReader()
  server.startServer()
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      server.ready,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(Error('QUIC startup timed out')), 10000)
      })
    ])
  } catch (error) {
    if (server.transportInt) server.stopServer()
    throw error
  } finally {
    clearTimeout(timeout)
  }
  async function accept() {
    for (;;) {
      const { value: session, done } = await reader.read()
      if (done) return
      session.closed.catch(() => {})
      // libquiche forwards the validated CONNECT headers to the session.
      const { header, peerAddress } = session as WebTransportSession & {
        header?: Record<string, string>
        peerAddress?: string
      }
      const target = header && route(header)
      const release = target && limits.take(peerAddress?.split(':')[0] ?? 'unknown')
      if (!target || !release) {
        session.close()
        continue
      }
      const { game, port } = target
      game.sessions.add(session)
      changed?.(limits.size)
      void Promise.race([session.closed, play(session, port, target.content, transfer, game)])
        .catch(() => {})
        .finally(() => {
          game.sessions.delete(session)
          release()
          changed?.(limits.size)
          session.close()
        })
    }
  }
  void accept().catch(error => console.error('WebTransport listener failed', error))
  return {
    alive: true,
    get active() {
      return limits.size
    },
    async close() {
      for (const game of games.values()) for (const session of game.sessions) session.close()
      server.stopServer()
      await server.closed
    }
  }
}
