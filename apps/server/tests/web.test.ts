import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { webPage } from '../scripts/build.ts'
import { type Backend, createWebServer, sameOrigin, staticFile } from '../src/web/http.ts'
import { LEGACY_STAMP, seedEngine, STAMP } from '../src/web/seed.ts'

const temp = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `frag16-${name}-`))

/** A web server over a fake controller, with the given handlers, on a free port. */
async function serve(handlers: Partial<Backend['handlers']> = {}) {
  const ui = temp('ui')
  fs.writeFileSync(path.join(ui, 'index.html'), '<!doctype html><title>Frag16 Server</title>')
  fs.writeFileSync(path.join(ui, 'app.js'), 'console.log(1)')
  const backend = { handlers: handlers as Backend['handlers'], server: new EventEmitter() }
  const server = createWebServer(backend, ui)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const close = () => {
    server.close()
    server.closeAllConnections()
  }
  return { base, backend, server, close }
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

test('the page files are only those in its own folder', () => {
  const ui = '/opt/frag16-server/web'
  // Resolved as the platform resolves paths: on Windows the folder is on the current drive.
  assert.equal(staticFile(ui, '/'), path.resolve(ui, 'index.html'))
  assert.equal(staticFile(ui, '/app.css'), path.resolve(ui, 'app.css'))
  assert.equal(staticFile(ui, '/../web.cjs'), undefined)
  assert.equal(staticFile(ui, '/%2e%2e/web.cjs'), undefined)
  assert.equal(staticFile(ui, '/%E0%A4%A'), undefined)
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
    assert.deepEqual(await (await post(base + '/api/snapshot', undefined)).json(), { result: { maps: ['de_dust2'] } })
    assert.deepEqual(await (await post(base + '/api/changeMap', 'de_inferno')).json(), { result: null })
    assert.deepEqual(seen, ['de_inferno'])
    assert.deepEqual(await (await post(base + '/api/start', undefined)).json(), { error: 'Install the engine first.' })
    assert.equal((await post(base + '/api/hide', undefined)).status, 404, 'only the renderer channels')
    assert.equal((await fetch(base + '/api/snapshot')).status, 405)
    const text = await fetch(base + '/api/snapshot', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{}'
    })
    assert.equal(text.status, 415, 'a form or plain text post from another site is refused')
  } finally {
    close()
  }
})

// With no sign-in, a page on another site must not be able to drive the server through a visitor's browser.
test("another site's page can't call the server", async () => {
  let calls = 0
  const { base, close } = await serve({
    stop: () => {
      calls++
    }
  })
  try {
    assert.equal((await post(base + '/api/stop', undefined, { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
    assert.equal((await post(base + '/api/stop', undefined, { Origin: 'https://evil.example' })).status, 403)
    assert.equal(calls, 0)
    assert.equal((await post(base + '/api/stop', undefined, { 'Sec-Fetch-Site': 'same-origin' })).status, 200)
    assert.equal(calls, 1)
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

test("the server's state, log lines, download progress and new snapshots reach the page as events", async () => {
  const { base, backend, close } = await serve()
  const controller = new AbortController()
  try {
    const response = await fetch(base + '/api/events', { signal: controller.signal })
    assert.match(response.headers.get('content-type') ?? '', /^text\/event-stream/)
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let text = ''
    const until = async (part: string) => {
      while (!text.includes(part)) text += decoder.decode((await reader.read()).value)
    }
    await until('retry: 2000')
    backend.server.emit('state', { status: 'Online', players: 2 })
    backend.server.emit('log', { message: 'Map changed.' })
    backend.server.emit('progress', { stage: 'downloading', done: 1, total: 2 })
    backend.server.emit('progress', null)
    backend.server.emit('refresh', { installed: true })
    await until('event: refresh\ndata: {"installed":true}')
    assert.match(text, /event: state\ndata: {"status":"Online","players":2}\n\n/)
    assert.match(text, /event: log\ndata: {"message":"Map changed."}\n\n/)
    assert.match(text, /event: progress\ndata: {"stage":"downloading","done":1,"total":2}\n\n/)
  } finally {
    controller.abort()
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
