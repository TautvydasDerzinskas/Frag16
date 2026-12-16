import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createAdminLock, type AdminLock } from '../src/web/admin-lock.ts'
import { defaults } from '../src/main/config.ts'
import { createWebServer, type FleetBackend, type ServerBackend } from '../src/web/http.ts'
import { loadPlay, type PlayContext, type PlayHost, playServer } from '../src/web/play.ts'

/** A play host that records what reaches it. */
function fakeHost() {
  const seen: { pathname: string; query: string }[] = []
  let upgrades = 0
  const host: PlayHost = {
    request(_req, res, pathname, query) {
      seen.push({ pathname, query: query.toString() })
      res.end('play')
    },
    upgrade(_req, socket) {
      upgrades++
      socket.end('HTTP/1.1 101 Switching Protocols\r\n\r\n')
    }
  }
  return { host, seen, upgrades: () => upgrades }
}

async function serve(play?: PlayHost, admin?: AdminLock) {
  const ui = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-play-ui-'))
  fs.writeFileSync(path.join(ui, 'index.html'), '<!doctype html><title>Frag16 Server</title>')
  const backend: ServerBackend = { handlers: {} as ServerBackend['handlers'], server: new EventEmitter() }
  const fleet: FleetBackend = {
    handlers: {} as FleetBackend['handlers'],
    events: new EventEmitter(),
    server: id => (id === 1 ? backend : undefined),
    first: () => 1
  }
  const server = createWebServer(fleet, ui, id => (id === 1 ? play : undefined), admin)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  const close = () => {
    server.close()
    server.closeAllConnections()
  }
  return { base: `http://127.0.0.1:${port}`, port, server, close }
}

/** Sends a WebSocket upgrade request and returns the status line of the answer. */
function upgrade(port: number, pathname: string, headers: Record<string, string> = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', () => {
      const lines = [
        `GET ${pathname} HTTP/1.1`,
        `Host: 127.0.0.1:${port}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version: 13',
        ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`)
      ]
      socket.write(lines.join('\r\n') + '\r\n\r\n')
    })
    let text = ''
    socket.on('data', chunk => (text += chunk.toString()))
    socket.on('close', () => resolve(text.split('\r\n')[0] ?? ''))
    socket.on('error', reject)
  })
}

test("the web server hands requests under a server's play/ to its play page, with their query", async () => {
  const { host, seen } = fakeHost()
  const { base, close } = await serve(host)
  try {
    const page = await fetch(base + '/servers/1/play', { redirect: 'manual' })
    assert.equal(page.status, 308)
    assert.equal(page.headers.get('location'), 'play/')
    assert.equal(await (await fetch(base + '/servers/1/play/')).text(), 'play')
    await fetch(base + '/servers/1/play/content/manifest.json?map=de_dust2')
    assert.deepEqual(seen, [
      { pathname: '', query: '' },
      { pathname: 'content/manifest.json', query: 'map=de_dust2' }
    ])
    assert.equal((await fetch(base + '/servers/1/')).status, 200, "the server's own page is still there")
  } finally {
    close()
  }
})

// Hosts shared http://host:8080/play/ with friends before a container ran several servers.
test("an old link to /play/ opens the first server's play page", async () => {
  const { host } = fakeHost()
  const { base, close } = await serve(host)
  try {
    const page = await fetch(base + '/play/?name=Mira', { redirect: 'manual' })
    assert.equal(page.status, 308)
    assert.equal(page.headers.get('location'), '../servers/1/play/?name=Mira')
    assert.equal(await (await fetch(base + '/play/')).text(), 'play', 'followed, it reaches the play page')
  } finally {
    close()
  }
})

test('without a play page, play/ is not found and no WebSocket opens', async () => {
  const { base, port, close } = await serve()
  try {
    assert.equal((await fetch(base + '/servers/1/play/')).status, 404)
    assert.equal((await fetch(base + '/play/')).status, 404)
    assert.match(await upgrade(port, '/servers/1/play/socket'), /403/)
  } finally {
    close()
  }
})

test("only this server's own page may open the game's WebSocket", async () => {
  const fake = fakeHost()
  const { port, close } = await serve(fake.host)
  try {
    const socket = '/servers/1/play/socket'
    assert.match(await upgrade(port, socket, { Origin: 'https://evil.example' }), /403/)
    assert.match(await upgrade(port, socket, { 'Sec-Fetch-Site': 'cross-site' }), /403/)
    assert.match(await upgrade(port, '/servers/1/api/events', { Origin: `http://127.0.0.1:${port}` }), /403/)
    assert.match(await upgrade(port, '/servers/2/play/socket', { Origin: `http://127.0.0.1:${port}` }), /403/)
    assert.equal(fake.upgrades(), 0)
    assert.match(await upgrade(port, socket, { Origin: `http://127.0.0.1:${port}` }), /101/)
    assert.equal(fake.upgrades(), 1)
  } finally {
    close()
  }
})

test("the play page is loaded from the image's play folder, when it has one", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-play-'))
  const context: PlayContext = { dir, game: '/data/game', server: '/data/engine-v1/cstrike', running: () => null }
  assert.equal(loadPlay(context), undefined)
  fs.writeFileSync(
    path.join(dir, 'host.cjs'),
    'exports.createPlayHost = context => ({ context, request() {}, upgrade() {} })'
  )
  const host = loadPlay(context) as PlayHost & { context: PlayContext }
  assert.equal(host.context, context)
})

test('the play page joins the server only while it is online, by what the server says about itself', () => {
  const settings = { ...defaults(), name: 'My server', map: 'de_dust2', slots: 12, port: 27016 }
  assert.equal(playServer({ settings, state: { status: 'Offline' } }), null)
  assert.equal(playServer({ settings, state: { status: 'Starting' } }), null)
  assert.deepEqual(
    playServer({
      settings,
      state: {
        status: 'Online',
        name: 'Renamed',
        map: 'cs_office',
        players: 3,
        slots: 16,
        amxxLoaded: true,
        next: 'de_nuke',
        until: 1_800_000_000_000
      }
    }),
    {
      name: 'Renamed',
      map: 'cs_office',
      players: 3,
      slots: 16,
      amxx: true,
      port: 27016,
      next: 'de_nuke',
      until: 1_800_000_000_000
    }
  )
  assert.deepEqual(playServer({ settings, state: { status: 'Online' } }), {
    name: 'My server',
    map: 'de_dust2',
    players: 0,
    slots: 12,
    amxx: false,
    port: 27016
  })
})

test('locking admin keeps direct and legacy play links and game sockets public', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-play-lock-'))
  const admin = createAdminLock(dir)
  const code = fs.readFileSync(path.join(dir, 'admin-setup-code'), 'utf8').trim()
  await admin.handle({ action: 'setup', code, next: 'container password' }, '', 'host')
  const { host } = fakeHost()
  const { base, port, close } = await serve(host, admin)
  t.after(() => {
    close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  assert.equal((await fetch(base + '/servers/1/api/events')).status, 401)
  assert.equal(await (await fetch(base + '/play/')).text(), 'play')
  assert.equal(await (await fetch(base + '/servers/1/play/content/file')).text(), 'play')
  assert.match(await upgrade(port, '/servers/1/play/socket'), /101 Switching/)
})
