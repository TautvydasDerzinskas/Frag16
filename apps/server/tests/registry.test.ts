import assert from 'node:assert/strict'
import http from 'node:http'
import net, { type AddressInfo } from 'node:net'
import test from 'node:test'
import {
  createRegistry,
  DEFAULT_REGISTRY,
  listenForStatus,
  registryUrl,
  type Status,
  statusOf,
  statusResponse
} from '../src/main/registry.ts'
import { GAME_MODES, MODE_PLUGINS, modeOf } from '../src/shared/modes.ts'
import { catalog } from '../src/main/amxx.ts'
import { defaults } from '../src/main/config.ts'
import type { LogLevel } from '../src/shared/types.ts'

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

/** One raw HTTP exchange with a TCP port, as the registry's probe makes it. */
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

/** A free TCP port on loopback. */
async function freePort(): Promise<number> {
  const server = net.createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  await new Promise(resolve => server.close(resolve))
  return port
}

type Seen = { method: string; url: string; body: string; authorization?: string }

/** A stand-in for frag16.com's registry: it answers with `reply`, after checking the server back when asked to. */
async function fakeRegistry(reply: (seen: Seen) => Promise<[number, unknown]> | [number, unknown]) {
  const seen: Seen[] = []
  const server = http.createServer((request, response) => {
    let body = ''
    request.on('data', chunk => (body += chunk))
    request.on('end', async () => {
      const entry = {
        method: request.method ?? '',
        url: request.url ?? '',
        body,
        authorization: request.headers.authorization
      }
      seen.push(entry)
      const [code, json] = await reply(entry)
      response.writeHead(code, { 'Content-Type': 'application/json' })
      response.end(json === undefined ? '' : JSON.stringify(json))
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/servers`
  return { url, seen, close: () => new Promise(resolve => server.close(resolve)) }
}

function logger() {
  const lines: [string, LogLevel | undefined][] = []
  return { lines, log: (message: string, level?: LogLevel) => lines.push([message, level]) }
}

test('FRAG16_REGISTRY: frag16.com unless set, and 0 or empty keeps the server off that list', () => {
  assert.equal(registryUrl(undefined), DEFAULT_REGISTRY)
  assert.equal(DEFAULT_REGISTRY, 'https://frag16.com/api/servers')
  assert.equal(registryUrl('0'), undefined)
  assert.equal(registryUrl(''), undefined)
  assert.equal(registryUrl('http://127.0.0.1:8787/api/servers'), 'http://127.0.0.1:8787/api/servers')
})

test('the status names the game mode from the plugins, and only exists while the server is online', () => {
  const settings = defaults()
  assert.equal(modeOf({ amxx: { enabled: true, plugins: ['statsx', 'zombie_plague'], options: {} } }), 'zombie')
  assert.equal(modeOf({ amxx: { enabled: true, plugins: ['war3ft'], options: {} } }), 'war3')
  assert.equal(modeOf({ amxx: { enabled: false, plugins: ['war3ft'], options: {} } }), 'classic')
  assert.equal(modeOf({ amxx: { enabled: true, plugins: ['statsx', 'frag16_csdm'], options: {} } }), 'csdm')
  assert.equal(modeOf({ amxx: { enabled: true, plugins: ['statsx', 'frag16_gungame'], options: {} } }), 'gungame')
  assert.equal(statusOf({ status: 'Starting' }, settings, '0.1.0'), undefined)
  assert.deepEqual(
    statusOf({ status: 'Online', name: 'Mine', map: 'de_nuke', players: 3, bots: 1, slots: 12 }, settings, '0.1.0'),
    { name: 'Mine', map: 'de_nuke', players: 3, bots: 1, slots: 12, mode: modeOf(settings), version: '0.1.0' }
  )
})

test('every game mode plugin names the mode it reports, by an id frag16.com knows', () => {
  const modePlugins = catalog.filter(plugin => plugin.tier === 1).map(plugin => plugin.id)
  assert.deepEqual(Object.keys(MODE_PLUGINS).toSorted(), modePlugins.toSorted())
  for (const id of modePlugins) {
    const mode = modeOf({ amxx: { enabled: true, plugins: ['statsx', id], options: {} } })
    assert.notEqual(mode, 'classic')
    assert.ok(GAME_MODES.includes(mode), `${id} reports ${mode}`)
  }
  assert.equal(modeOf({ amxx: { enabled: true, plugins: ['statsx', 'welcome'], options: {} } }), 'classic')
  // Released servers send these ids: they never change, and new modes only add to them.
  assert.deepEqual(GAME_MODES, ['classic', 'zombie', 'war3', 'csdm', 'gungame'])
})

test('the status reply answers only its own path, with the nonce it was sent', () => {
  assert.deepEqual(statusResponse(`GET /frag16/status?nonce=${NONCE} HTTP/1.1`, status), {
    code: 200,
    body: JSON.stringify({ nonce: NONCE, ...status })
  })
  assert.equal(statusResponse(`GET /frag16/status?nonce=${NONCE} HTTP/1.1`, undefined).code, 503)
  assert.equal(statusResponse('GET /frag16/status?nonce=short HTTP/1.1', status).code, 400)
  assert.equal(statusResponse('GET / HTTP/1.1', status).code, 404)
  assert.equal(statusResponse(`POST /frag16/status?nonce=${NONCE} HTTP/1.1`, status).code, 404)
  assert.equal(statusResponse('\u0016\u0003\u0001 TLS hello', status).code, 404)
})

test('the status listener answers over TCP and closes the connection', async () => {
  const port = await freePort()
  const server = await listenForStatus(port, () => status, '127.0.0.1')
  try {
    const reply = await ask(port, `GET /frag16/status?nonce=${NONCE} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`)
    assert.match(reply, /^HTTP\/1\.1 200 OK\r\n/)
    assert.deepEqual(JSON.parse(reply.slice(reply.indexOf('\r\n\r\n') + 4)), { nonce: NONCE, ...status })
    assert.match(await ask(port, 'GET /admin HTTP/1.1\r\n\r\n'), /^HTTP\/1\.1 404 /)
    await assert.rejects(
      listenForStatus(port, () => status, '127.0.0.1'),
      /EADDRINUSE/
    )
  } finally {
    server.close()
  }
})

test('a listed server registers when online, shows it, and unregisters with its token when it stops', async () => {
  const port = await freePort()
  // Like the real registry, this one checks the status reply before it answers.
  const registry = await fakeRegistry(async ({ method }) => {
    if (method === 'DELETE') return [204, undefined]
    const reply = await ask(port, `GET /frag16/status?nonce=${NONCE} HTTP/1.1\r\n\r\n`)
    assert.match(reply, /"name":"Frag16 Classic"/)
    return [201, { id: 'k3x9k3x9k3', token: 'secret-token-0123456789', interval: 1800 }]
  })
  const { lines, log } = logger()
  let changes = 0
  const list = createRegistry({
    url: registry.url,
    log,
    status: () => status,
    changed: () => changes++,
    listenHost: '127.0.0.1'
  })
  try {
    await list.online(port)
    assert.deepEqual(list.listing(), { status: 'listed', text: 'Listed on frag16.com' })
    assert.deepEqual(lines, [['Listed on frag16.com/servers.', 'success']])
    assert.deepEqual(JSON.parse(registry.seen[0]?.body ?? ''), { port })
    assert.ok(changes >= 2, 'the window hears of checking and of the result')

    await list.online(port)
    assert.equal(registry.seen.length, 1, 'state updates while online register only once')

    await list.offline()
    assert.equal(list.listing(), undefined)
    assert.deepEqual(registry.seen[1], {
      method: 'DELETE',
      url: '/api/servers/k3x9k3x9k3',
      body: '',
      authorization: 'Bearer secret-token-0123456789'
    })
    await assert.rejects(ask(port, 'GET / HTTP/1.1\r\n\r\n'), /ECONNREFUSED/, 'the status listener closed')
  } finally {
    await list.offline()
    await registry.close()
  }
})

test("a server the registry can't reach says why, once, and stays off the list", async () => {
  const port = await freePort()
  const message =
    'Not reachable from the internet at 203.0.113.7:27015. Forward port 27015, TCP and UDP, to this server.'
  const registry = await fakeRegistry(() => [422, { error: 'unreachable', message }])
  const { lines, log } = logger()
  const list = createRegistry({ url: registry.url, log, status: () => status, listenHost: '127.0.0.1' })
  try {
    await list.online(port)
    assert.deepEqual(list.listing(), { status: 'problem', text: message })
    assert.deepEqual(lines, [[message, 'error']])
    await list.offline()
    assert.equal(registry.seen.length, 1, 'nothing to unregister')
  } finally {
    await list.offline()
    await registry.close()
  }
})

test('a registry that is down is tried again later, without an error in the console', async () => {
  const port = await freePort()
  const down = `http://127.0.0.1:${await freePort()}/api/servers`
  const { lines, log } = logger()
  const list = createRegistry({ url: down, log, status: () => status, listenHost: '127.0.0.1' })
  try {
    await list.online(port)
    assert.deepEqual(list.listing(), { status: 'problem', text: "Can't reach frag16.com right now" })
    assert.deepEqual(lines, [["Couldn't reach frag16.com to list this server. Trying again.", 'info']])
  } finally {
    await list.offline()
  }
})

test('with the registry turned off, nothing listens and nothing is sent', async () => {
  const port = await freePort()
  const list = createRegistry({ url: undefined, log: () => {}, status: () => status, listenHost: '127.0.0.1' })
  await list.online(port)
  assert.equal(list.listing(), undefined)
  await assert.rejects(ask(port, 'GET / HTTP/1.1\r\n\r\n'), /ECONNREFUSED/)
})

test("a port another program holds is reported, and the server isn't registered", async () => {
  const blocker = net.createServer()
  await new Promise<void>(resolve => blocker.listen(0, '127.0.0.1', resolve))
  const { port } = blocker.address() as AddressInfo
  const registry = await fakeRegistry(() => [
    201,
    { id: 'k3x9k3x9k3', token: 'secret-token-0123456789', interval: 1800 }
  ])
  const { lines, log } = logger()
  const list = createRegistry({ url: registry.url, log, status: () => status, listenHost: '127.0.0.1' })
  try {
    await list.online(port)
    assert.equal(list.listing()?.status, 'problem')
    assert.match(lines[0]?.[0] ?? '', new RegExp(`TCP port ${port} is in use`))
    assert.equal(registry.seen.length, 0)
  } finally {
    await list.offline()
    await registry.close()
    blocker.close()
  }
})
