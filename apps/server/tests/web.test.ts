import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createAdminLock, type AdminLock } from '../src/web/admin-lock.ts'
import { listPage, webPage } from '../scripts/build.ts'
import { writeWebApp } from '../scripts/web-app.ts'
import {
  createWebServer,
  type FleetBackend,
  legacyPlay,
  sameOrigin,
  type ServerBackend,
  staticFile
} from '../src/web/http.ts'
import { GAME_MODES } from '../src/shared/modes.ts'
import { LEGACY_STAMP, seedEngine, STAMP } from '../src/web/seed.ts'

const temp = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `frag16-${name}-`))

/**
 * A web server over a fake list of one server, server 1, with the given handlers for that server's calls and the
 * list's, on a free port.
 */
async function serve(
  handlers: Partial<ServerBackend['handlers']> = {},
  list: Partial<FleetBackend['handlers']> = {},
  admin?: AdminLock
) {
  const ui = temp('ui')
  fs.writeFileSync(path.join(ui, 'index.html'), '<!doctype html><title>A server</title>')
  fs.writeFileSync(path.join(ui, 'list.html'), '<!doctype html><title>Servers</title>')
  fs.writeFileSync(path.join(ui, 'app.js'), 'console.log(1)')
  const backend: ServerBackend = { handlers: handlers as ServerBackend['handlers'], server: new EventEmitter() }
  const fleet: FleetBackend = {
    handlers: list as FleetBackend['handlers'],
    events: new EventEmitter(),
    server: id => (id === 1 ? backend : undefined),
    first: () => 1
  }
  fs.writeFileSync(path.join(ui, 'login.html'), '<html data-root="ROOT/">Unlock admin</html>')
  const server = createWebServer(fleet, ui, undefined, admin)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const close = () => {
    server.close()
    server.closeAllConnections()
  }
  return { base, backend, fleet, server, close, ui }
}

/** Reads a stream of events until `part` has come. */
async function events(base: string, url: string, signal: AbortSignal) {
  const response = await fetch(base + url, { signal })
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let text = ''
  return {
    response,
    text: () => text,
    until: async (part: string) => {
      while (!text.includes(part)) text += decoder.decode((await reader.read()).value)
    }
  }
}

const post = (url: string, arg: unknown, headers: Record<string, string> = {}) =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ arg })
  })

test('the web server serves the page with headers that keep other sites from framing it', async () => {
  const { base, close } = await serve()
  try {
    const page = await fetch(base + '/')
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type') ?? '', /^text\/html/)
    assert.equal(page.headers.get('content-security-policy'), "frame-ancestors 'none'")
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff')
    assert.match((await fetch(base + '/app.js')).headers.get('content-type') ?? '', /^text\/javascript/)
    assert.equal((await fetch(base + '/missing.js')).status, 404)
  } finally {
    close()
  }
})

test('both Docker pages install the same control panel under the proxy path', async t => {
  const { base, ui, close } = await serve()
  t.after(() => {
    close()
    fs.rmSync(ui, { recursive: true, force: true })
  })
  writeWebApp(ui)
  const read = (file: string) => fs.readFileSync(path.join(import.meta.dirname, '../src/renderer', file), 'utf8')
  const index = read('index.html')
  assert.doesNotMatch(index, /rel="manifest"/, 'the Electron window stays unchanged')
  for (const [page, route] of [
    [listPage(read('list.html'), index), ''],
    [webPage(index), 'servers/1/']
  ] as const) {
    for (const root of [base + '/', base + '/control/']) {
      const link = (rel: string) => {
        const href = page.match(new RegExp(`<link rel="${rel}"[^>]*href="([^"]+)"`))?.[1]
        assert.ok(href)
        return new URL(href, root + route).href
      }
      assert.equal(link('manifest'), root + 'manifest.webmanifest')
      assert.equal(link('apple-touch-icon'), root + 'apple-touch-icon.png')
    }
  }

  const response = await fetch(base + '/manifest.webmanifest')
  assert.equal(response.headers.get('content-type'), 'application/manifest+json')
  const app = (await response.json()) as {
    start_url: string
    scope: string
    display: string
    name: string
    icons: { src: string; sizes: string; purpose: string }[]
  }
  assert.equal(app.name, 'Frag16 Self-hosted Server')
  assert.equal(app.display, 'standalone')
  assert.equal(app.start_url, './')
  assert.equal(app.scope, './')
  assert.deepEqual(
    app.icons.filter(icon => icon.purpose === 'any').map(icon => icon.sizes),
    ['192x192', '512x512']
  )
  assert.ok(app.icons.some(icon => icon.purpose === 'maskable'))
  for (const { src, sizes } of [...app.icons, { src: 'apple-touch-icon.png', sizes: '180x180' }]) {
    const icon = await fetch(new URL(src, response.url))
    assert.equal(icon.headers.get('content-type'), 'image/png')
    const bytes = Buffer.from(await icon.arrayBuffer())
    assert.equal(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`, sizes)
  }
})

test("the list of servers is at /, and each server's own page under /servers/<id>/", async () => {
  const { base, close } = await serve()
  try {
    assert.match(await (await fetch(base + '/')).text(), /<title>Servers/)
    assert.match(await (await fetch(base + '/servers/1/')).text(), /<title>A server/)
    assert.match((await fetch(base + '/servers/1/app.js')).headers.get('content-type') ?? '', /^text\/javascript/)
    const bare = await fetch(base + '/servers/1?tab=x', { redirect: 'manual' })
    assert.equal(bare.status, 308)
    assert.equal(bare.headers.get('location'), '1/?tab=x', 'relative, so it holds behind a proxy under a sub-path')
    assert.equal((await fetch(base + '/servers/2/')).status, 404, 'no such server')
    assert.equal((await fetch(base + '/servers/1/list.html')).status, 404, "a server's path has no list")
    assert.equal((await fetch(base + '/index.html')).status, 404, 'the list has no server page of its own')
  } finally {
    close()
  }
})

test('the page files are only those in its own folder', () => {
  const ui = '/opt/frag16-server/web'
  // Resolved as the platform resolves paths: on Windows the folder is on the current drive.
  assert.equal(staticFile(ui, '/'), path.resolve(ui, 'index.html'))
  assert.equal(staticFile(ui, '/app.css'), path.resolve(ui, 'app.css'))
  assert.equal(staticFile(ui, '/../web.cjs'), undefined)
  assert.equal(staticFile(ui, '/%2e%2e/web.cjs'), undefined)
  assert.equal(staticFile(ui, '/%E0%A4%A'), undefined)
  assert.equal(staticFile(ui, '/', 'list.html'), path.resolve(ui, 'list.html'))
})

test('an old link to the play page goes to the same place on the first server, by a relative path', () => {
  // Each is relative to the folder of the address asked for: / for /play, /play/ for /play/, and so on.
  assert.equal(legacyPlay('/play', 1), 'servers/1/play/')
  assert.equal(legacyPlay('/play/', 1), '../servers/1/play/')
  assert.equal(
    legacyPlay('/play/content/manifest.json', 3, '?map=de_dust2'),
    '../../servers/3/play/content/manifest.json?map=de_dust2'
  )
})

test('a call runs the handler of that name and returns its result or its error', async () => {
  const seen: unknown[] = []
  const { base, close } = await serve({
    changeMap: arg => {
      seen.push(arg)
    },
    snapshot: () => ({ maps: ['de_dust2'] }),
    start: () => {
      throw Error('Install the engine first.')
    }
  })
  try {
    const api = base + '/servers/1/api/'
    assert.deepEqual(await (await post(api + 'snapshot', undefined)).json(), { result: { maps: ['de_dust2'] } })
    assert.deepEqual(await (await post(api + 'changeMap', 'de_inferno')).json(), { result: null })
    assert.deepEqual(seen, ['de_inferno'])
    assert.deepEqual(await (await post(api + 'start', undefined)).json(), { error: 'Install the engine first.' })
    assert.equal((await post(api + 'hide', undefined)).status, 404, 'only the renderer channels')
    assert.equal((await post(base + '/api/start', undefined)).status, 404, "a server's calls are under its path")
    assert.equal((await fetch(api + 'snapshot')).status, 405)
    const text = await fetch(api + 'snapshot', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{}'
    })
    assert.equal(text.status, 415, 'a form or plain text post from another site is refused')
  } finally {
    close()
  }
})

test("the list's calls run its handlers, and only its own", async () => {
  const { base, close } = await serve(
    {},
    {
      servers: () => ({ servers: [] }),
      removeServer: () => {
        throw Error('Keep at least one server.')
      }
    }
  )
  try {
    assert.deepEqual(await (await post(base + '/api/servers', undefined)).json(), { result: { servers: [] } })
    assert.deepEqual(await (await post(base + '/api/removeServer', 1)).json(), { error: 'Keep at least one server.' })
    assert.equal((await post(base + '/servers/1/api/removeServer', 1)).status, 404, "not a server's call")
  } finally {
    close()
  }
})

// Even with the lock disabled, a page on another site must not be able to drive the server through a visitor's browser.
test("another site's page can't call the server", async () => {
  let calls = 0
  const stop = () => {
    calls++
  }
  const { base, close } = await serve({ stop }, { stopServer: stop })
  try {
    for (const url of [base + '/servers/1/api/stop', base + '/api/stopServer']) {
      assert.equal((await post(url, 1, { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
      assert.equal((await post(url, 1, { Origin: 'https://evil.example' })).status, 403)
    }
    assert.equal(calls, 0)
    assert.equal((await post(base + '/servers/1/api/stop', undefined, { 'Sec-Fetch-Site': 'same-origin' })).status, 200)
    assert.equal((await post(base + '/api/stopServer', 1, { 'Sec-Fetch-Site': 'same-origin' })).status, 200)
    assert.equal(calls, 2)
  } finally {
    close()
  }
})

test('a request from this server or a program counts as its own', () => {
  assert.equal(sameOrigin({}), true, 'curl and other programs')
  assert.equal(sameOrigin({ 'sec-fetch-site': 'same-origin' }), true)
  assert.equal(sameOrigin({ 'sec-fetch-site': 'same-site' }), false)
  assert.equal(sameOrigin({ origin: 'http://10.0.0.5:8080', host: '10.0.0.5:8080' }), true)
  assert.equal(
    sameOrigin({ origin: 'https://cs.example', host: '127.0.0.1:8080', 'x-forwarded-host': 'cs.example' }),
    true
  )
  assert.equal(sameOrigin({ origin: 'https://evil.example', host: '10.0.0.5:8080' }), false)
  assert.equal(sameOrigin({ origin: 'null', host: '10.0.0.5:8080' }), false)
})

test('a reverse proxy like nginx passes the events on as they come, without buffering them', async () => {
  const { base, close } = await serve()
  const controller = new AbortController()
  try {
    const response = await fetch(base + '/api/events', { signal: controller.signal })
    assert.equal(response.headers.get('x-accel-buffering'), 'no')
  } finally {
    controller.abort()
    close()
  }
})

test("the server's state, log lines, download progress and new snapshots reach its page as events", async () => {
  const { base, backend, close } = await serve()
  const controller = new AbortController()
  try {
    const { response, text: read, until } = await events(base, '/servers/1/api/events', controller.signal)
    assert.match(response.headers.get('content-type') ?? '', /^text\/event-stream/)
    await until('retry: 2000')
    backend.server.emit('state', { status: 'Online', players: 2 })
    backend.server.emit('log', { message: 'Map changed.' })
    backend.server.emit('progress', { stage: 'downloading', done: 1, total: 2 })
    backend.server.emit('progress', null)
    backend.server.emit('refresh', { installed: true })
    await until('event: refresh\ndata: {"installed":true}')
    const text = read()
    assert.match(text, /event: state\ndata: {"status":"Online","players":2}\n\n/)
    assert.match(text, /event: log\ndata: {"message":"Map changed."}\n\n/)
    assert.match(text, /event: progress\ndata: {"stage":"downloading","done":1,"total":2}\n\n/)
  } finally {
    controller.abort()
    close()
  }
})

test("the list's servers, its refreshes and a download's progress reach the list page as events", async () => {
  const { base, fleet, close } = await serve()
  const controller = new AbortController()
  try {
    const { text, until } = await events(base, '/api/events', controller.signal)
    await until('retry: 2000')
    fleet.events.emit('servers', [{ id: 1, status: 'Online' }])
    fleet.events.emit('progress', { stage: 'downloading', done: 1, total: 2 })
    fleet.events.emit('refresh', { max: 8 })
    await until('event: refresh\ndata: {"max":8}')
    assert.match(text(), /event: servers\ndata: \[{"id":1,"status":"Online"}\]\n\n/)
    assert.match(text(), /event: progress\ndata: {"stage":"downloading","done":1,"total":2}\n\n/)
  } finally {
    controller.abort()
    close()
  }
})

// Each open page has a stream; the server's emitter has one listener per topic for all of them, so a host with many
// tabs open gets no warning about too many listeners, and a page that goes takes nothing with it.
test('many pages listening to one server share its listeners, and leave none behind', async () => {
  const { base, backend, close } = await serve()
  const pages = Array.from({ length: 12 }, () => new AbortController())
  try {
    const streams = await Promise.all(pages.map(page => events(base, '/servers/1/api/events', page.signal)))
    await Promise.all(streams.map(stream => stream.until('retry: 2000')))
    assert.equal(backend.server.listenerCount('state'), 1)
    backend.server.emit('state', { status: 'Stopping' })
    await Promise.all(streams.map(stream => stream.until('"Stopping"')))
    for (const page of pages) page.abort()
    for (let wait = 0; backend.server.listenerCount('state') && wait < 50; wait++)
      await new Promise(r => setTimeout(r, 20))
    assert.equal(backend.server.listenerCount('state'), 0)
  } finally {
    for (const page of pages) page.abort()
    close()
  }
})

test('the web page may connect to the server it came from, and has a tab icon', () => {
  const html =
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; connect-src 'none'; object-src 'none'\">" +
    '<title>Frag16 Server</title>'
  assert.match(webPage(html), /connect-src 'self'; object-src 'none'/)
  assert.match(webPage(html), /<link rel="icon" href="mark.svg" type="image\/svg\+xml">\n  <title>/)
  assert.throws(() => webPage('<title>no policy</title>'), /connect-src 'none'/)
})

// Without it a phone's browser lays the page out 980px wide and shrinks it, so the phone layout never showed.
test('the web page lays out for the width of the phone it is opened on', () => {
  const html = '<meta http-equiv="Content-Security-Policy" content="connect-src \'none\'"><title>Frag16 Server</title>'
  assert.match(
    webPage(html),
    /^<meta name="viewport" content="width=device-width, initial-scale=1">\n  <meta http-equiv/
  )
})

test("the list page takes the server page's shared blocks, and fails loudly without one", () => {
  const index = '<!-- shared:symbols --><svg id="s"></svg><!-- /shared:symbols --><p>only here</p>'
  assert.equal(
    listPage('<body><!-- shared:symbols --><main></main></body>', index),
    '<body><svg id="s"></svg><main></main></body>'
  )
  assert.throws(() => listPage('<!-- shared:updates -->', index), /no shared updates block/)
})

// The list's code and the drawer and toast it shares find their elements by id, and $ throws on a missing one.
test('every element the list page looks up, and every icon it uses, is on the built page', () => {
  const read = (file: string) => fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8')
  const page = listPage(read('src/renderer/list.html'), read('src/renderer/index.html'))
  assert.doesNotMatch(page, /<!-- shared:/)
  const ids = new Set([...page.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id))
  const code = ['list/main.ts', 'list/table.ts', 'list/dialog.ts', 'list/dock.ts', 'panels/updates.ts', 'notify.ts']
    .map(file => read(`src/renderer/${file}`))
    .join('\n')
  const wanted = [
    ...[...code.matchAll(/\$(?:<[^>]+>)?\('#([A-Za-z]+)'/g)].map(([, id]) => id),
    ...[...code.matchAll(/field(?:<[^>]+>)?\('([A-Za-z]+)'\)/g)].map(([, id]) => id),
    ...[...code.matchAll(/for \(const id of \[([^\]]+)\]\)/g)].flatMap(([, list]) =>
      [...list!.matchAll(/'#([A-Za-z]+)'/g)].map(([, id]) => id)
    ),
    ...[...code.matchAll(/icon\('([a-z0-9-]+)'\)/g)].map(([, id]) => id),
    ...[...page.matchAll(/href="#([a-z0-9-]+)"/g)].map(([, id]) => id),
    // Every mode has its icon and a tile to pick it.
    ...GAME_MODES.map(mode => `mode-${mode}`)
  ]
  assert.ok(wanted.length > 40, 'the lookups were found')
  for (const id of new Set(wanted)) assert.ok(ids.has(id!), `#${id} is on the list page`)
  for (const mode of GAME_MODES) assert.match(page, new RegExp(`<input type="radio" name="mode" value="${mode}">`))
})

test("the image's engine is copied into the volume once, and again when the image's engine changes", () => {
  const seed = temp('seed')
  const root = path.join(temp('data'), 'engine-v1')
  fs.mkdirSync(path.join(seed, 'cstrike', 'dlls'), { recursive: true })
  fs.writeFileSync(path.join(seed, 'xash'), 'engine 1')
  fs.writeFileSync(path.join(seed, 'cstrike', 'dlls', 'cs_amd64.so'), 'game 1')
  fs.writeFileSync(path.join(seed, STAMP), 'build 1')
  assert.equal(seedEngine(seed, root), true)
  assert.equal(fs.readFileSync(path.join(root, 'xash'), 'utf8'), 'engine 1')
  fs.writeFileSync(path.join(root, 'cstrike', 'server.cfg'), 'hostname mine')
  assert.equal(seedEngine(seed, root), false, 'the same engine is not copied again')
  fs.writeFileSync(path.join(seed, 'xash'), 'engine 2')
  fs.writeFileSync(path.join(seed, STAMP), 'build 2')
  assert.equal(seedEngine(seed, root), true)
  assert.equal(fs.readFileSync(path.join(root, 'xash'), 'utf8'), 'engine 2')
  assert.equal(
    fs.readFileSync(path.join(root, 'cstrike', 'server.cfg'), 'utf8'),
    'hostname mine',
    "Frag16 Server's own files stay"
  )
  assert.equal(fs.readFileSync(path.join(root, STAMP), 'utf8'), 'build 2')
})

test('a volume from before the rename keeps its engine under the new stamp, without copying it again', () => {
  const seed = temp('seed')
  const root = path.join(temp('data'), 'engine-v1')
  fs.mkdirSync(root, { recursive: true })
  fs.writeFileSync(path.join(seed, 'xash'), 'engine 1')
  fs.writeFileSync(path.join(seed, STAMP), 'build 1')
  fs.writeFileSync(path.join(root, 'xash'), 'engine 1, as copied before')
  fs.writeFileSync(path.join(root, LEGACY_STAMP), 'build 1')
  assert.equal(seedEngine(seed, root), false)
  assert.equal(fs.readFileSync(path.join(root, 'xash'), 'utf8'), 'engine 1, as copied before')
  assert.equal(fs.readFileSync(path.join(root, STAMP), 'utf8'), 'build 1')
  assert.equal(fs.existsSync(path.join(root, LEGACY_STAMP)), false)
})

test('the lock covers both pages, calls and live streams, including connections open during setup and logout', async t => {
  const dir = temp('admin')
  let calls = 0
  const hit = () => ++calls
  const { base, ui, close } = await serve({ snapshot: hit }, { servers: hit }, createAdminLock(dir))
  t.after(() => {
    close()
    for (const folder of [dir, ui]) fs.rmSync(folder, { recursive: true, force: true })
  })
  const auth = (data: unknown, headers: Record<string, string> = {}) =>
    fetch(base + '/admin-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data)
    })
  const streams = await Promise.all(['/api/events', '/servers/1/api/events'].map(url => fetch(base + url)))
  const setup = {
    action: 'setup',
    code: fs.readFileSync(path.join(dir, 'admin-setup-code'), 'utf8').trim(),
    next: 'container password'
  }
  assert.equal((await auth(setup, { origin: 'https://other.example' })).status, 403)
  assert.equal((await auth(setup, { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await auth({ action: 'setup' })).status, 400)
  const result = await auth(setup, { 'x-forwarded-proto': 'https' })
  const cookie = result.headers.get('set-cookie')!
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /SameSite=Strict/)
  assert.match(cookie, /Secure/)
  const headers = { cookie: cookie.split(';')[0]! }
  assert.deepEqual(await result.json(), { enabled: true }, 'the secret is only in the cookie')
  for (const stream of streams) assert.match(await stream.text(), /event: access/)
  for (const [route, name, root] of [
    ['/', 'servers', './'],
    ['/servers/1/', 'snapshot', '../../']
  ] as const) {
    const page = await fetch(base + route)
    assert.equal(page.headers.get('cache-control'), 'no-store')
    assert.ok((await page.text()).includes('data-root="' + root + '"'))
    assert.equal((await fetch(base + route + 'api/events')).status, 401)
    const api = base + route + 'api/' + name
    assert.equal((await post(api, undefined)).status, 401)
    assert.equal((await post(api, undefined, { cookie: 'frag16_admin=bogus' })).status, 401)
    assert.equal((await post(api, undefined, { ...headers, origin: 'https://other.example' })).status, 403)
    assert.equal((await post(api, undefined, headers)).status, 200)
    assert.doesNotMatch(await (await fetch(base + route, { headers })).text(), /Unlock admin/)
  }
  assert.equal(calls, 2)
  assert.equal((await fetch(base + '/app.js')).status, 404)
  assert.equal((await fetch(base + '/app.js', { headers })).status, 200)
  const stream = await fetch(base + '/servers/1/api/events', { headers })
  const logout = await auth({ action: 'logout' }, headers)
  assert.match(logout.headers.get('set-cookie')!, /Max-Age=0/)
  assert.match(await stream.text(), /event: access/)
  assert.equal((await post(base + '/api/servers', undefined, headers)).status, 401)
})

test('a call takes 64 KiB, and the advertisement picture 1 MiB', async () => {
  let got = 0
  const { base, close } = await serve({
    advertPicture: arg => (got = String((arg as { data: string }).data).length),
    command: () => undefined
  })
  try {
    const picture = await post(base + '/servers/1/api/advertPicture', { data: 'x'.repeat(256 * 1024) })
    assert.equal(picture.status, 200)
    assert.equal(got, 256 * 1024)
    assert.equal((await post(base + '/servers/1/api/advertPicture', { data: 'x'.repeat(2 * 1024 * 1024) })).status, 413)
    assert.equal((await post(base + '/servers/1/api/command', { data: 'x'.repeat(256 * 1024) })).status, 413)
  } finally {
    close()
  }
})
