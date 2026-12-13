import assert from 'node:assert/strict'
import { once } from 'node:events'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test, { type TestContext } from 'node:test'
import {
  commandFrame,
  encodeFrame,
  FrameReader,
  freePort,
  tailLines,
  xrconArgs,
  xrconLink
} from '../src/main/console.ts'
import { defaults } from '../src/main/config.ts'
import { Server } from '../src/main/server.ts'

/** Waits until `check` holds, or fails after `ms`. */
async function until(check: () => boolean, ms = 3000): Promise<void> {
  for (const end = Date.now() + ms; !check(); await delay(20)) if (Date.now() > end) assert.fail('timed out')
}

/** An XRCON server like the engine's: handshake frames on connect, then each command frame it receives. */
async function fakeXrcon(t: TestContext, port: number, handshake = true): Promise<string[]> {
  const commands: string[] = []
  const sockets = new Set<net.Socket>()
  const server = net.createServer(socket => {
    sockets.add(socket)
    if (handshake) {
      socket.write(
        Buffer.concat([
          encodeFrame('AINF', Buffer.alloc(77)),
          encodeFrame('ADON', Buffer.from('\0\0\0\x04HLDS')),
          encodeFrame('CHAN', Buffer.alloc(60))
        ])
      )
    } else {
      socket.write('SSH-2.0-OpenSSH_9.9\r\n')
    }
    const reader = new FrameReader()
    socket.on('data', (chunk: Buffer) => {
      for (const { type, payload } of reader.push(chunk))
        if (type === 'CMND') commands.push(payload.toString('utf8').replace(/\0$/, ''))
    })
    socket.on('error', () => {})
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  // Closing a server leaves its connections open, so they are closed too.
  t.after(() => {
    for (const socket of sockets) socket.destroy()
    server.close()
  })
  return commands
}

test('XRCON frames carry their type, version and length, and are read back across any split', () => {
  const frame = commandFrame('status')
  assert.equal(frame.toString('latin1', 0, 4), 'CMND')
  assert.equal(frame.readUInt32BE(4), 0xd4)
  assert.equal(frame.readUInt16BE(8), frame.length)
  assert.equal(frame.subarray(12).toString(), 'status\0')
  const stream = Buffer.concat([encodeFrame('AINF', Buffer.alloc(77)), commandFrame('a'), commandFrame('bc')])
  const reader = new FrameReader()
  const frames = [
    ...reader.push(stream.subarray(0, 5)),
    ...reader.push(stream.subarray(5, 95)),
    ...reader.push(stream.subarray(95))
  ]
  assert.deepEqual(
    frames.map(({ type }) => type),
    ['AINF', 'CMND', 'CMND']
  )
  assert.equal(frames[2]?.payload.toString(), 'bc\0')
  assert.throws(() => new FrameReader().push(Buffer.from('SSH-2.0-OpenSSH_9.9\r\n')), /Not an XRCON frame/)
})

test('the engine is told to log its console and listen for XRCON on loopback', () => {
  assert.deepEqual(xrconArgs(41000), ['-log', 'engine', '+xrcon_enable', '1', '+xrcon_address', '127.0.0.1:41000'])
})

test('commands sent while the engine starts wait for its XRCON console, then go in order', async t => {
  const port = await freePort()
  const errors: string[] = []
  const link = xrconLink(port, message => errors.push(message), 20)
  // A failed wait must not leave the link retrying, which would keep the test process running.
  t.after(() => link.close())
  link.send('hostname "Renamed"')
  link.send('yb_quota 2')
  await delay(100) // Nothing listens yet: the link keeps trying.
  const commands = await fakeXrcon(t, port)
  await until(() => commands.length === 2)
  link.close('quit')
  await until(() => commands.length === 3)
  assert.deepEqual(commands, ['hostname "Renamed"', 'yb_quota 2', 'quit'])
  assert.deepEqual(errors, [])
})

test('a server stopped while its engine starts still gets quit once the console answers', async t => {
  const port = await freePort()
  const link = xrconLink(port, () => {}, 20)
  t.after(() => link.close())
  link.send('yb_quota 2')
  link.close('quit') // Stop pressed before the engine listens.
  await delay(100)
  const commands = await fakeXrcon(t, port)
  await until(() => commands.length === 2)
  assert.deepEqual(commands, ['yb_quota 2', 'quit'])
})

test('closing the link with no last command stops its retries at once', async t => {
  const port = await freePort()
  const link = xrconLink(port, () => {}, 20)
  link.send('quit')
  link.close()
  await delay(100)
  const commands = await fakeXrcon(t, port)
  await delay(200)
  assert.deepEqual(commands, [])
})

test('no command reaches a program on the port that is not an XRCON console', async t => {
  const port = await freePort()
  const commands = await fakeXrcon(t, port, false)
  const errors: string[] = []
  const link = xrconLink(port, message => errors.push(message), 20)
  t.after(() => link.close())
  link.send('quit')
  await until(() => errors.length === 1)
  assert.match(errors[0] ?? '', /not the server's console/)
  await delay(100)
  link.close()
  assert.deepEqual(commands, [])
})

test('a followed log gives each whole line once, from a file that appears late, grows and is truncated', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-tail-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'engine.log')
  const lines: string[] = []
  const tail = tailLines(file, line => lines.push(line), 10)
  t.after(() => tail.stop())
  await delay(50)
  fs.writeFileSync(file, 'first\r\nsec')
  await until(() => lines.length === 1)
  fs.appendFileSync(file, 'ond\nthird\n')
  await until(() => lines.length === 3)
  fs.writeFileSync(file, 'new\n')
  await until(() => lines.length === 4)
  fs.appendFileSync(file, 'unfinished')
  await tail.stop()
  assert.deepEqual(lines, ['first', 'second', 'third', 'new', 'unfinished'])
})

// The engine's Windows console reads only the keyboard, so a command written to its standard input never arrives.
// This fake engine behaves that way: it logs to engine.log and takes commands only over XRCON.
const windowsEngine = `
const fs = require('node:fs'), net = require('node:net')
const args = process.argv.slice(1)
const [host, port] = args[args.indexOf('+xrcon_address') + 1].split(':')
if (args[args.indexOf('-log') + 1] !== 'engine') process.exit(3)
const log = line => fs.appendFileSync('engine.log', line + '\\n')
log('[05:00:00] Dll loaded for game "Counter-Strike"')
console.log('Dll loaded for game "Counter-Strike"') // Where a console is attached, the same line also goes there.
net.createServer(socket => {
  const frame = (type, body) => { const b = Buffer.alloc(12 + body.length); b.write(type, 0, 'latin1'); b.writeUInt32BE(0xd4, 4); b.writeUInt16BE(b.length, 8); body.copy(b, 12); return b }
  socket.write(Buffer.concat([frame('AINF', Buffer.alloc(77)), frame('ADON', Buffer.from('HLDS')), frame('CHAN', Buffer.alloc(60))]))
  let pending = Buffer.alloc(0)
  socket.on('data', chunk => {
    pending = Buffer.concat([pending, chunk])
    while (pending.length >= 12 && pending.length >= pending.readUInt16BE(8)) {
      const command = pending.toString('utf8', 12, pending.readUInt16BE(8)).replace(/\\0$/, '')
      pending = pending.subarray(pending.readUInt16BE(8))
      log('] ' + command)
      if (command === 'quit') process.exit(0)
    }
  })
}).listen(Number(port), host)
setTimeout(() => process.exit(2), 10000)
`

test('on Windows a server is reached through XRCON, and its output read from the engine log', async t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-xrcon-'))
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
  fs.writeFileSync(path.join(cwd, 'engine.log'), 'a stale line from the last run\n')
  const server = new Server(() => ({
    file: process.execPath,
    args: ['-e', windowsEngine, '--'],
    console: 'xrcon',
    options: { cwd, env: process.env }
  }))
  t.after(() => server.stop())
  const settings = { ...defaults(), port: 0 }
  await server.start(settings)
  const output = () => server.logs.filter(entry => entry.level === 'output').map(entry => entry.message)
  await until(() => output().includes('Dll loaded for game "Counter-Strike"'))
  server.configure({ ...settings, name: 'Renamed' })
  await until(() => output().includes('] hostname "Renamed"'))
  await server.stop()
  assert.equal(server.state.status, 'Offline')
  assert.deepEqual(output(), ['Dll loaded for game "Counter-Strike"', '] hostname "Renamed"', '] quit'])
})
