// How Frag16 Server talks to a running server's console. On macOS and Linux the engine reads commands from its standard
// input and prints to its standard output. On Windows it does neither: its dedicated console reads only keyboard
// events from a console window of its own (engine/platform/win32/con_win.c). There Frag16 Server reads the engine's log
// file, which gets every console line, and sends commands over XRCON, the engine's TCP console, on loopback.
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import dgram from 'node:dgram'
import fs from 'node:fs'
import net from 'node:net'
import { createInterface } from 'node:readline'

/** Which way a server's console is reached. */
export type ConsoleKind = 'stdio' | 'xrcon'

/** The console of a running server: commands go in, and each output line goes to the `line` callback given. */
export type ConsoleLink = {
  send(command: string): void
  /** Sends a last command, if any, and closes the link. */
  close(last?: string): void
}

export const consoleKind: ConsoleKind = process.platform === 'win32' ? 'xrcon' : 'stdio'

/** The log file the engine writes with `-log engine`, in its working folder. */
export const logFile = 'engine.log'

/**
 * Engine arguments, after the others, for a console reached over XRCON on `port` with output to `logFile`. The
 * engine finds -log anywhere, and a - argument ends the + command before it.
 */
export const xrconArgs = (port: number): string[] => [
  '-log',
  'engine',
  '+xrcon_enable',
  '1',
  '+xrcon_address',
  '127.0.0.1:' + port
]

export function stdioLink(child: ChildProcessWithoutNullStreams): ConsoleLink {
  return {
    send: command => {
      child.stdin.write(command + '\n')
    },
    close: last => {
      child.stdin.end(last === undefined ? undefined : last + '\n')
    }
  }
}

/** Calls `line` for each line the child prints, on either stream. */
export function readLines(child: ChildProcessWithoutNullStreams, line: (text: string) => void): void {
  for (const stream of [child.stdout, child.stderr]) createInterface({ input: stream }).on('line', line)
}

// XRCON frames: a 12-byte header (type as four ASCII letters, version, whole length, handle; big-endian), then the
// payload. Documentation/extensions/xrcon-protocol.md in FWGS/xash3d-fwgs.
const HEADER = 12
const VERSION = 0xd4
const MAX_FRAME = HEADER + 4136

export type Frame = { type: string; payload: Buffer }

export function encodeFrame(type: string, payload: Buffer): Buffer {
  const frame = Buffer.alloc(HEADER + payload.length)
  frame.write(type, 0, 4, 'latin1')
  frame.writeUInt32BE(VERSION, 4)
  frame.writeUInt16BE(frame.length, 8)
  payload.copy(frame, HEADER)
  return frame
}

/** A command frame: the command, then a null. */
export const commandFrame = (command: string): Buffer => encodeFrame('CMND', Buffer.from(command + '\0', 'utf8'))

/** Splits a TCP stream into frames. Throws on a frame no XRCON server would send. */
export class FrameReader {
  private pending = Buffer.alloc(0)

  push(chunk: Buffer): Frame[] {
    this.pending = Buffer.concat([this.pending, chunk])
    const frames: Frame[] = []
    while (this.pending.length >= HEADER) {
      const length = this.pending.readUInt16BE(8)
      if (length < HEADER || length > MAX_FRAME) throw Error(`Not an XRCON frame (length ${length}).`)
      if (this.pending.length < length) break
      frames.push({ type: this.pending.toString('latin1', 0, 4), payload: this.pending.subarray(HEADER, length) })
      this.pending = this.pending.subarray(length)
    }
    return frames
  }
}

/** The handshake an XRCON server sends first: its info, its name, then its channels. */
const HANDSHAKE = ['AINF', 'ADON', 'CHAN', 'PRNT']

/**
 * Connects to the engine's XRCON console on loopback, retrying while the engine starts. Commands sent before it
 * connects wait and go in order, and so does a last command given to `close`; `close()` with none stops at once. A peer that doesn't open with XRCON's handshake is dropped, so a command never
 * reaches some other program that happens to hold the port. Its output frames are read and dropped: the log file
 * has the same lines, from the first one.
 */
export function xrconLink(port: number, report: (message: string) => void, retryMs = 200): ConsoleLink {
  const queue: string[] = []
  let socket: net.Socket | undefined
  let ready = false
  let closing: string | undefined | null = null
  let retry: NodeJS.Timeout | undefined

  const flush = () => {
    if (!ready || !socket) return
    for (const command of queue.splice(0)) socket.write(commandFrame(command))
    if (closing === undefined) socket.end()
    else if (closing !== null) socket.end(commandFrame(closing))
  }

  const connect = () => {
    const reader = new FrameReader()
    const current = net.connect({ host: '127.0.0.1', port })
    socket = current
    current.on('data', (chunk: Buffer) => {
      try {
        for (const { type } of reader.push(chunk)) {
          if (ready) continue
          if (!HANDSHAKE.includes(type)) throw Error(`unexpected ${JSON.stringify(type)} frame`)
          ready = true
          flush()
        }
      } catch (error) {
        report(`The program on TCP port ${port} is not the server's console (${(error as Error).message}).`)
        closing = undefined
        current.destroy()
      }
    })
    current.on('error', () => {})
    current.on('close', () => {
      if (socket !== current) return
      socket = undefined
      const wasReady = ready
      ready = false
      // The engine accepts one client and may not be listening yet: try again until the link is closed, or, when it
      // closed with a last command, until that command has gone.
      if (closing === null || (typeof closing === 'string' && !wasReady))
        retry = setTimeout(connect, wasReady ? 0 : retryMs)
    })
  }

  connect()
  return {
    send(command) {
      queue.push(command)
      flush()
    },
    close(last) {
      closing = last
      if (ready) flush()
      // A last command (quit) waits for a console still starting, and goes after its handshake. The server kills the
      // engine if it never comes.
      else if (last === undefined) {
        clearTimeout(retry)
        socket?.destroy()
      }
    }
  }
}

/** A free TCP port on loopback, for the engine's XRCON console. */
export async function freePort(): Promise<number> {
  const server = net.createServer()
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as net.AddressInfo
  await new Promise(resolve => server.close(resolve))
  return port
}

/**
 * Follows a log file as the engine writes it, calling `line` for each whole line: from its start, through a file
 * that appears late or is truncated. `stop` reads what is left, then stops.
 */
export function tailLines(file: string, line: (text: string) => void, everyMs = 200): { stop(): Promise<void> } {
  let offset = 0
  let partial = ''
  let reading = Promise.resolve()
  const read = async () => {
    const handle = await fs.promises.open(file, 'r').catch(() => undefined)
    if (!handle) return
    try {
      const { size } = await handle.stat()
      if (size < offset) offset = 0
      if (size === offset) return
      const buffer = Buffer.alloc(size - offset)
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset)
      offset += bytesRead
      const lines = (partial + buffer.toString('utf8', 0, bytesRead)).split(/\r?\n/)
      partial = lines.pop() ?? ''
      for (const text of lines) line(text)
    } finally {
      await handle.close()
    }
  }
  const tick = () => {
    reading = reading.then(read).catch(() => {})
  }
  const timer = setInterval(tick, everyMs)
  return {
    async stop() {
      clearInterval(timer)
      tick()
      await reading
      if (partial) line(partial)
      partial = ''
    }
  }
}

/** Rejects when a game server can't have this UDP port: something else holds it. */
export function checkPort(port: number, lan: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4')
    socket.once('error', () => {
      socket.close()
      reject(Error(`UDP port ${port} is unavailable. Choose another port under General.`))
    })
    socket.bind(port, lan ? '0.0.0.0' : '127.0.0.1', () => socket.close(() => resolve()))
  })
}
