import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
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
  const host: PlayHost = {
    request(_req, res, pathname, query) {
      seen.push({ pathname, query: query.toString() })
      res.end('play')
    },
    connect() {
      return { gamePort: 27016, servicePort: 27023, fingerprints: ['a'.repeat(64)], ticket: 'test' }
    }
  }
  return { host, seen }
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

const connect = (base: string, headers: Record<string, string>) =>
  fetch(base + '/servers/1/play/connect', { method: 'POST', headers })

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

test('without a play page, play/ is not found', async () => {
  const { base, server, close } = await serve()
  try {
    assert.equal((await fetch(base + '/servers/1/play/')).status, 404)
    assert.equal((await fetch(base + '/play/')).status, 404)
    assert.equal(server.listenerCount('upgrade'), 0)
  } finally {
    close()
  }
})

test('only a same-origin play page can request a ticket, including through an HTTPS proxy', async t => {
  const { host } = fakeHost()
  const { base, server, close } = await serve(host)
  t.after(close)
  assert.equal(server.listenerCount('upgrade'), 0)
  assert.equal((await fetch(base + '/servers/1/play/connect')).status, 405)
  assert.equal((await connect(base, {})).status, 403)
  assert.equal((await connect(base, { origin: 'https://evil.example' })).status, 403)
  assert.equal((await connect(base, { origin: base, 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  assert.equal((await connect(base, { origin: 'http://game.lan', 'X-Forwarded-Host': 'game.lan' })).status, 403)
  const ticket = await connect(base, { origin: 'https://game.lan:444', 'X-Forwarded-Host': 'game.lan:444' })
  assert.equal(ticket.status, 200)
  assert.match(ticket.headers.get('cache-control') ?? '', /no-store/)
  assert.deepEqual(await ticket.json(), host.connect?.('https://game.lan:444'))
  host.connect = () => undefined
  assert.equal((await connect(base, { origin: base })).status, 503)
})

test("the play page is loaded from the image's play folder, when it has one", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-play-'))
  const context: PlayContext = { dir, game: '/data/game', server: '/data/engine-v1/cstrike', running: () => null }
  assert.equal(loadPlay(context), undefined)
  fs.writeFileSync(path.join(dir, 'host.cjs'), 'exports.createPlayHost = context => ({ context, request() {} })')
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
      state: { status: 'Online', name: 'Renamed', map: 'cs_office', players: 3, slots: 16, amxxLoaded: true }
    }),
    { mode: 'classic', name: 'Renamed', map: 'cs_office', players: 3, slots: 16, amxx: true, port: 27016 }
  )
  assert.equal(playServer({ settings: defaults('war3'), state: { status: 'Online' } })?.mode, 'war3')
  assert.deepEqual(playServer({ settings, state: { status: 'Online' } }), {
    mode: 'classic',
    name: 'My server',
    map: 'de_dust2',
    players: 0,
    slots: 12,
    amxx: false,
    port: 27016
  })
})

test('locking admin keeps direct and legacy play links and play tickets public', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-play-lock-'))
  const admin = createAdminLock(dir)
  const code = fs.readFileSync(path.join(dir, 'admin-setup-code'), 'utf8').trim()
  await admin.handle({ action: 'setup', code, next: 'container password' }, '', 'host')
  const { host } = fakeHost()
  const { base, close } = await serve(host, admin)
  t.after(() => {
    close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  assert.equal((await fetch(base + '/servers/1/api/events')).status, 401)
  assert.equal(await (await fetch(base + '/play/')).text(), 'play')
  assert.equal(await (await fetch(base + '/servers/1/play/content/file')).text(), 'play')
  assert.equal((await connect(base, { origin: base })).status, 200)
})
