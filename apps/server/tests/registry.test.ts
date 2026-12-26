import assert from 'node:assert/strict'
import http from 'node:http'
import net, { type AddressInfo } from 'node:net'
import test from 'node:test'
import { listenOnGamePort } from '../src/main/game-port.ts'
import {
  createRegistry,
  DEFAULT_REGISTRY,
  registryUrl,
  type Status,
  statusOf,
  statusResponse
} from '../src/main/registry.ts'
import { MODE_PLUGINS, modeOf } from '../src/games/cs16/modes.ts'
import { GAME_MODES } from '../src/shared/modes.ts'
import { catalog } from '../src/games/cs16/amxx.ts'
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

/** The game port's listener on loopback, which the fake registry checks the way frag16.com does. */
const listen = (port: number) => listenOnGamePort(port, { status: () => status, file: () => undefined }, '127.0.0.1')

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
  const url = (path: string) => new URL(path, 'http://game-port')
  assert.deepEqual(statusResponse('GET', url(`/frag16/status?nonce=${NONCE}`), status), {
    code: 200,
    body: JSON.stringify({ nonce: NONCE, ...status })
  })
  assert.equal(statusResponse('GET', url(`/frag16/status?nonce=${NONCE}`), undefined).code, 503)
  assert.equal(statusResponse('GET', url('/frag16/status?nonce=short'), status).code, 400)
  assert.equal(statusResponse('GET', url('/'), status).code, 404)
  assert.equal(statusResponse('POST', url(`/frag16/status?nonce=${NONCE}`), status).code, 404)
  assert.equal(statusResponse('HEAD', url(`/frag16/status?nonce=${NONCE}`), status).code, 404)
})

test('a listed server registers when online, shows it, and unregisters with its token when it stops', async () => {
  const port = await freePort()
  const listener = await listen(port)
  // Like the real registry, this one checks the status reply before it answers.
  const registry = await fakeRegistry(async ({ method }) => {
    if (method === 'DELETE') return [204, undefined]
    const reply = await ask(port, `GET /frag16/status?nonce=${NONCE} HTTP/1.1\r\nConnection: close\r\n\r\n`)
    assert.match(reply, /"name":"Frag16 Classic"/)
    return [201, { id: 'k3x9k3x9k3', token: 'secret-token-0123456789', interval: 1800, address: '203.0.113.7' }]
  })
  const { lines, log } = logger()
  let changes = 0
  const list = createRegistry({ url: registry.url, log, changed: () => changes++ })
  try {
    await list.online(port)
    assert.deepEqual(list.listing(), { status: 'listed', text: 'Listed on frag16.com' })
    assert.deepEqual(lines, [['Listed on frag16.com/servers.', 'success']])
    assert.deepEqual(JSON.parse(registry.seen[0]?.body ?? ''), { port })
    assert.equal(list.address(), '203.0.113.7', 'the address players reach it at, from the reply')
    assert.ok(changes >= 2, 'the window hears of checking and of the result')

    await list.online(port)
    assert.equal(registry.seen.length, 1, 'state updates while online register only once')

    changes = 0
    await list.offline()
    assert.equal(list.listing(), undefined)
    assert.equal(list.address(), undefined)
    assert.ok(changes >= 1)
    assert.deepEqual(registry.seen[1], {
      method: 'DELETE',
      url: '/api/servers/k3x9k3x9k3',
      body: '',
      authorization: 'Bearer secret-token-0123456789'
    })
  } finally {
    await list.offline()
    await registry.close()
    listener.close()
  }
})

test('an address in the reply that is not an IPv4 address is not used', async () => {
  for (const address of ['2001:db8::1', 'http://x/', '1.2.3.4" ; quit', undefined]) {
    const registry = await fakeRegistry(() => [201, { id: 'k3x9k3x9k3', token: 'secret-token-0123456789', address }])
    const list = createRegistry({ url: registry.url, log: () => {} })
    try {
      await list.online(await freePort())
      assert.equal(list.listing()?.status, 'listed')
      assert.equal(list.address(), undefined, String(address))
    } finally {
      await list.offline()
      await registry.close()
    }
  }
})

test("a server the registry can't reach says why, once, and stays off the list", async () => {
  const port = await freePort()
  const message =
    'Not reachable from the internet at 203.0.113.7:27015. Forward port 27015, TCP and UDP, to this server.'
  const registry = await fakeRegistry(() => [422, { error: 'unreachable', message }])
  const { lines, log } = logger()
  const list = createRegistry({ url: registry.url, log })
  try {
    await list.online(port)
    assert.deepEqual(list.listing(), { status: 'problem', text: message })
    assert.deepEqual(lines, [[message, 'error']])
    assert.equal(list.address(), undefined)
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
  const list = createRegistry({ url: down, log })
  try {
    await list.online(port)
    assert.deepEqual(list.listing(), { status: 'problem', text: "Can't reach frag16.com right now" })
    assert.deepEqual(lines, [["Couldn't reach frag16.com to list this server. Trying again.", 'info']])
  } finally {
    await list.offline()
  }
})

test('with the registry turned off, nothing is sent and nothing is shown', async () => {
  const { lines, log } = logger()
  const list = createRegistry({ url: undefined, log })
  await list.online(await freePort())
  await list.blocked(await freePort())
  assert.equal(list.listing(), undefined)
  assert.equal(list.address(), undefined)
  assert.deepEqual(lines, [])
})

test("a game port another program holds is reported once, and the server isn't registered", async () => {
  const port = await freePort()
  const registry = await fakeRegistry(() => [201, { id: 'k3x9k3x9k3', token: 'secret-token-0123456789' }])
  const { lines, log } = logger()
  const list = createRegistry({ url: registry.url, log })
  try {
    await list.blocked(port)
    await list.blocked(port)
    assert.deepEqual(list.listing(), {
      status: 'problem',
      text: `TCP port ${port} is in use, so frag16.com can't check this server.`
    })
    assert.deepEqual(lines, [[`TCP port ${port} is in use, so frag16.com can't check this server.`, 'error']])
    await list.offline()
    assert.equal(list.listing(), undefined)
    assert.equal(registry.seen.length, 0)
  } finally {
    await list.offline()
    await registry.close()
  }
})

test('listener refreshes coalesce behind a POST and shutdown deletes with the last token', async () => {
  const started = Promise.withResolvers<void>()
  const finish = Promise.withResolvers<void>()
  let count = 0
  const registry = await fakeRegistry(async ({ method }) => {
    if (method === 'DELETE') return [204, undefined]
    const n = ++count
    if (n === 3) {
      started.resolve()
      await finish.promise
    }
    return [201, { id: 'game', token: 'token-' + n }]
  })
  const list = createRegistry({ url: registry.url, log: logger().log })
  let snapshots = 0
  try {
    await list.online(27015, () => ({ servicePort: 27023 + snapshots++ }))
    const first = list.refresh()
    list.refresh()
    list.refresh()
    assert.equal(snapshots, 2)
    await started.promise
    assert.equal(snapshots, 3)
    const stopped = list.offline()
    finish.resolve()
    await Promise.all([first, stopped])
    assert.deepEqual(
      registry.seen.map(r => r.method),
      ['POST', 'POST', 'POST', 'DELETE']
    )
    assert.equal(registry.seen[3]?.authorization, 'Bearer token-3')
    assert.equal(list.listing(), undefined)
  } finally {
    finish.resolve()
    await list.offline()
    await registry.close()
  }
})
