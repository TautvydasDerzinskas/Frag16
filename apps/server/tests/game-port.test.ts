import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import net, { type AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createGamePort, type GamePortHandlers, listenOnGamePort } from '../src/main/game-port.ts'
import type { Status } from '../src/main/registry.ts'

const status: Status = {
  name: 'Frag16 Classic',
  map: 'de_dust2',
  players: 10,
  bots: 8,
  slots: 16,
  mode: 'classic',
  version: '0.1.0'
}
const NONCE = 'abcdefghijklmnopqrstuvwx'

/** One raw HTTP exchange with a TCP port, as frag16.com's check makes it. */
function ask(port: number, text: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1')
    let reply = ''
    socket.on('data', chunk => (reply += chunk))
    socket.on('end', () => resolve(reply))
    socket.on('error', reject)
    socket.write(text)
  })
}

/** A request the way a player's game makes one for a file. */
function fetchFile(port: number, file: string, method = 'GET') {
  return new Promise<{ code: number; length: string | undefined; body: Buffer }>((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port, path: file, method, agent: false }, response => {
      const chunks: Buffer[] = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('end', () =>
        resolve({
          code: response.statusCode ?? 0,
          length: response.headers['content-length'],
          body: Buffer.concat(chunks)
        })
      )
    })
    request.on('error', reject)
    request.end()
  })
}

async function freePort(): Promise<number> {
  const server = net.createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  await new Promise(resolve => server.close(resolve))
  return port
}

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-game-port-'))
const map = path.join(folder, 'de_test.bsp')
fs.writeFileSync(map, Buffer.alloc(70000, 7))
test.after(() => fs.rmSync(folder, { recursive: true, force: true }))

/** Handlers that serve one map file, `/maps/de_test.bsp`, and the status. */
const handlers = (): GamePortHandlers => ({
  status: () => status,
  file: pathname => (pathname === '/maps/de_test.bsp' ? map : undefined)
})

test("the game port answers frag16.com's status check, and closes the connection", async () => {
  const port = await freePort()
  const server = await listenOnGamePort(port, handlers(), '127.0.0.1')
  try {
    const reply = await ask(port, `GET /frag16/status?nonce=${NONCE} HTTP/1.1\r\nHost: x\r\n\r\n`)
    assert.match(reply, /^HTTP\/1\.1 200 OK\r\n/)
    assert.match(reply, /\r\nConnection: close\r\n/i)
    assert.deepEqual(JSON.parse(reply.slice(reply.indexOf('\r\n\r\n') + 4)), { nonce: NONCE, ...status })
    assert.match(await ask(port, 'GET /frag16/status?nonce=short HTTP/1.1\r\n\r\n'), /^HTTP\/1\.1 400 /)
  } finally {
    server.close()
  }
})

test("the game port gives players' games the files it has, and nothing else", async () => {
  const port = await freePort()
  const server = await listenOnGamePort(port, handlers(), '127.0.0.1')
  try {
    const got = await fetchFile(port, '/maps/de_test.bsp')
    assert.equal(got.code, 200)
    assert.equal(got.length, '70000')
    assert.deepEqual(got.body, Buffer.alloc(70000, 7))

    const head = await fetchFile(port, '/maps/de_test.bsp', 'HEAD')
    assert.equal(head.code, 200)
    assert.equal(head.length, '70000')
    assert.equal(head.body.length, 0)

    assert.equal((await fetchFile(port, '/maps/de_other.bsp')).code, 404)
    assert.equal((await fetchFile(port, '/maps/de_test.bsp', 'POST')).code, 404)
    assert.equal((await fetchFile(port, '/maps/de_test.bsp', 'PUT')).code, 404)
    assert.match(await ask(port, 'GET /admin HTTP/1.1\r\n\r\n'), /^HTTP\/1\.1 404 /)
    assert.match(await ask(port, '\u0016\u0003\u0001 TLS hello\r\n\r\n'), /^HTTP\/1\.1 400 /)
  } finally {
    server.close()
  }
})

test('the game port says when another program holds it', async () => {
  const port = await freePort()
  const server = await listenOnGamePort(port, handlers(), '127.0.0.1')
  try {
    await assert.rejects(listenOnGamePort(port, handlers(), '127.0.0.1'), /EADDRINUSE/)
  } finally {
    server.close()
  }
})

test('the game port opens once for the port the server runs on, and closes with it', async () => {
  const port = await freePort()
  const gamePort = createGamePort(handlers())
  const other = createGamePort(handlers())
  try {
    assert.equal(await gamePort.open(port, '127.0.0.1'), true)
    assert.equal(await gamePort.open(port, '127.0.0.1'), true, 'opening it again keeps the one listening')
    assert.equal((await fetchFile(port, '/maps/de_test.bsp')).code, 200)
    assert.equal(await other.open(port, '127.0.0.1'), false, 'held by another program')

    await gamePort.close()
    await assert.rejects(ask(port, 'GET / HTTP/1.1\r\n\r\n'), /ECONNREFUSED/)
    assert.equal(await other.open(port, '127.0.0.1'), true, 'free again')
  } finally {
    await Promise.all([gamePort.close(), other.close()])
  }
})

test('closing the game port while it opens leaves nothing listening', async () => {
  const port = await freePort()
  const gamePort = createGamePort(handlers())
  const opening = gamePort.open(port, '127.0.0.1')
  await gamePort.close()
  assert.equal(await opening, false)
  await assert.rejects(ask(port, 'GET / HTTP/1.1\r\n\r\n'), /ECONNREFUSED/)
})
