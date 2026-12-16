import { appendFile, mkdtemp, rename, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import net, { type AddressInfo } from 'node:net'
import { X509Certificate, createPrivateKey } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { certificates, rotationDue } from '../src/main/certificate.ts'
import { createServices, servicesPort } from '../src/main/services.ts'
import { localAccess } from '../src/main/local-play.ts'
import { type Game, playRoute, sendFile, transferQueue } from '../src/main/direct.ts'
import { downloadUrl } from '../src/main/downloads.ts'
test('a pinned certificate can rotate repeatedly, with an overlap for the server list', async () => {
  const day = 86400000
  let now = Date.now()
  let pair = await certificates(now)
  for (let i = 0; i < 4; i++) {
    const { current, next } = pair
    const x = new X509Certificate(current.cert)
    assert.ok(x.checkPrivateKey(createPrivateKey(current.privKey)))
    assert.equal(x.publicKey.asymmetricKeyDetails?.namedCurve, 'prime256v1')
    assert.equal(x.fingerprint256.replaceAll(':', '').toLowerCase(), pair.fingerprints[0])
    assert.ok(Date.parse(x.validTo) - Date.parse(x.validFrom) < 14 * day)
    assert.ok(!rotationDue(current, 0, now + 9 * day))
    assert.ok(rotationDue(current, 0, now + 10 * day))
    assert.ok(!rotationDue(current, 1, now + 10 * day))
    assert.ok(rotationDue(current, 1, now + 12 * day))
    now += 10 * day
    pair = await certificates(now, next)
    assert.equal(pair.current.fingerprint, next.fingerprint)
  }
})
test('the host can set a shared port and FastDL selects its own game', () => {
  assert.equal(servicesPort('28000'), 28000)
  for (const input of ['0', '65536', 'abc', '1234.5']) assert.throws(() => servicesPort(input))
  assert.equal(
    downloadUrl({ port: 27016, lan: true, listed: true }, { host: 'example.test', servicePort: 28000 }),
    'http://example.test:28000/servers/27016/'
  )
})
test('a slow file holds its slot while writes keep completing past 90 seconds', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'frag16-slow-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'map.bsp')
  await writeFile(file, Buffer.alloc(192 * 1024))
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const transfer = transferQueue(1)
  const next = t.mock.fn(async () => {})
  let elapsed = 0
  const slow = transfer(progress =>
    sendFile(
      file,
      {
        async write() {
          t.mock.timers.tick(50000)
          elapsed += 50000
          assert.equal(next.mock.callCount(), 0)
        }
      },
      progress
    )
  )
  const waiting = transfer(next)
  await Promise.all([slow, waiting])
  assert.ok(elapsed > 90000)
  assert.equal(next.mock.callCount(), 1)
})

test('a stalled web download releases its slot for the next player', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const transfer = transferQueue(1)
  const stalled = transfer(() => new Promise<void>(() => {}))
  const next = t.mock.fn(async () => {})
  const waiting = transfer(next)
  assert.equal(next.mock.callCount(), 0)
  t.mock.timers.tick(90000)
  await assert.rejects(stalled, /download timed out/)
  await waiting
  assert.equal(next.mock.callCount(), 1)
})

test('queued transfers release capacity after errors', async () => {
  const queue = transferQueue(2)
  let active = 0,
    peak = 0
  await Promise.allSettled(
    Array.from({ length: 10 }, (_, i) =>
      queue(async () => {
        peak = Math.max(peak, ++active)
        await new Promise(resolve => setImmediate(resolve))
        active--
        if (i % 2) throw Error('cancelled')
      })
    )
  )
  assert.equal(peak, 2)
  assert.equal(active, 0)
})

test('local tickets expire and only grant datagrams to the matching game and origin', () => {
  const local = localAccess()
  const other = localAccess()
  const games = new Map<number, Game>([
    [27015, { local, sessions: new Set() }],
    [27016, { local: other, sessions: new Set() }]
  ])
  const origin = 'https://game.lan'
  const site = 'https://frag16.com'
  const now = Date.now()
  const ticket = local.issue(origin, now)!
  assert.ok(ticket)
  assert.equal(local.issue('http://game.lan'), undefined)
  assert.equal(local.issue('null'), undefined)
  assert.ok(local.accepts(origin, ticket, now + 59999))
  assert.ok(!local.accepts(origin, ticket, now + 60000))
  const route = (port: number, from: string, path: string) =>
    playRoute({ origin: from, ':path': `/servers/${port}/play${path}` }, site, games)
  assert.deepEqual(route(27015, origin, '/' + ticket), { game: games.get(27015), port: 27015, content: undefined })
  assert.equal(route(27016, origin, '/' + ticket), undefined)
  assert.equal(route(27015, site, '/' + ticket), undefined)
  assert.equal(route(27015, origin, '/' + ticket + '0'), undefined)
  assert.equal(route(27015, site, ''), undefined)
  assert.equal(route(27015, origin, ''), undefined)
})

test('an unlisted Docker game can use WebTransport without advertising public web play', async t => {
  const temp = net.createServer()
  await new Promise<void>(resolve => temp.listen(0, '127.0.0.1', resolve))
  const port = (temp.address() as AddressInfo).port
  await new Promise(resolve => temp.close(resolve))
  const host = createServices(port)
  t.after(() => host.detach(27015))
  const origin = 'http://localhost:3210'
  await host.attach(27015, '127.0.0.1', { file: () => undefined, status: () => undefined }, undefined, () => {}, true)
  const endpoint = host.localPlay(27015, origin)
  assert.ok(host.available(27015))
  assert.equal(endpoint?.gamePort, 27015)
  assert.equal(endpoint?.servicePort, port)
  assert.equal(endpoint?.fingerprints.length, 2)
  assert.equal(host.registration(27015).fingerprints, undefined)
  assert.equal(host.localPlay(27016, origin), undefined)
  await host.detach(27015)
  assert.equal(host.localPlay(27015, origin), undefined)
})

test('two game routes share a live QUIC listener, rotate together and detach independently', async t => {
  const temp = net.createServer()
  await new Promise<void>(resolve => temp.listen(0, '127.0.0.1', resolve))
  const port = (temp.address() as AddressInfo).port
  await new Promise(resolve => temp.close(resolve))
  const host = createServices(port)
  const base = `http://127.0.0.1:${port}`
  const get = (prefix: string) => fetch(`${base}${prefix}/frag16/status?nonce=abcdefghijklmnop`)
  const changed = t.mock.fn()
  const start = Date.now()
  t.mock.timers.enable({ apis: ['setInterval'] })
  async function attach(gamePort: number) {
    const state = { port: gamePort, name: 'Server ' + gamePort, map: 'de_test', players: 1, slots: 12, amxx: false }
    await host.attach(
      gamePort,
      '127.0.0.1',
      {
        file: () => undefined,
        status: () => ({ ...state, version: 'dev', bots: 0, mode: 'classic', ...host.registration(gamePort) })
      },
      { dir: import.meta.dirname, game: '', server: '', running: () => ({ ...state, mode: 'classic' }) },
      changed,
      true
    )
  }
  try {
    await Promise.all([attach(27015), attach(27016)])
    const localPins = () => host.localPlay(27015, 'https://game.lan')?.fingerprints
    const before = host.registration(27015)
    assert.deepEqual(localPins(), before.fingerprints)
    assert.equal(before.fingerprints?.length, 2)
    assert.deepEqual(host.registration(27016), before)
    assert.equal(changed.mock.callCount(), 0)
    assert.equal((await get('')).status, 404)
    assert.equal((await get('/servers/27017')).status, 404)
    assert.equal((await get('/servers/27016')).status, 200)
    t.mock.method(Date, 'now', () => start + 11 * 86400000)
    t.mock.timers.tick(60000)
    await host.finished()
    assert.equal(host.registration(27016).fingerprints?.[0], before.fingerprints?.[1])
    assert.equal(changed.mock.callCount(), 2)
    // A new game can trigger the next rotation before the periodic timer runs.
    const rotated = host.registration(27015)
    assert.deepEqual(localPins(), rotated.fingerprints)
    t.mock.method(Date, 'now', () => start + 21 * 86400000)
    await attach(27017)
    assert.equal(host.registration(27017).fingerprints?.[0], rotated.fingerprints?.[1])
    assert.deepEqual(localPins(), host.registration(27017).fingerprints)
    assert.equal(changed.mock.callCount(), 4)
    t.mock.timers.tick(60000)
    await host.finished()
    assert.equal(changed.mock.callCount(), 4)
    await host.detach(27015)
    assert.equal((await get('/servers/27015')).status, 404)
    assert.equal((await get('/servers/27016')).status, 200)
  } finally {
    await host.detach(27015)
    await host.detach(27016)
    await host.detach(27017)
  }
  await assert.rejects(get('/servers/27016'))
})

test('web file replies stay framed across replacement, growth, truncation and empty files', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'frag16-web-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'map.bsp')
  async function reply(text: string, change: () => Promise<void>) {
    await writeFile(file, text)
    const parts: Buffer[] = []
    await sendFile(
      file,
      {
        async write(data) {
          parts.push(Buffer.from(data!))
          if (parts.length === 1) await change()
        }
      },
      () => {}
    )
    assert.equal(parts[0]?.readUInt32BE(), text.length)
    assert.equal(Buffer.concat(parts.slice(1)).toString(), text)
  }
  await reply('old', async () => {
    await rename(file, file + '.old')
    await writeFile(file, 'a new file')
  })
  await reply('old', () => appendFile(file, 'more'))
  await reply('', () => appendFile(file, 'later'))
  await assert.rejects(
    reply('old', () => truncate(file, 1)),
    /truncated/
  )
})
