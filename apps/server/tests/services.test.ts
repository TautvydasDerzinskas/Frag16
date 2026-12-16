import net, { type AddressInfo } from 'node:net'
import { X509Certificate, createPrivateKey } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { certificates, rotationDue } from '../src/main/certificate.ts'
import { createServices, servicesPort } from '../src/main/services.ts'
import { transferQueue } from '../src/main/direct.ts'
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
      { dir: import.meta.dirname, game: '', server: '', running: () => state },
      changed
    )
  }
  try {
    await Promise.all([attach(27015), attach(27016)])
    const before = host.registration(27015)
    assert.equal(before.fingerprints?.length, 2)
    assert.deepEqual(host.registration(27016), before)
    assert.equal((await get('')).status, 404)
    assert.equal((await get('/servers/27017')).status, 404)
    assert.equal((await get('/servers/27016')).status, 200)
    t.mock.method(Date, 'now', () => start + 11 * 86400000)
    t.mock.timers.tick(60000)
    await host.finished()
    assert.equal(host.registration(27016).fingerprints?.[0], before.fingerprints?.[1])
    assert.equal(changed.mock.callCount(), 2)
    await host.detach(27015)
    assert.equal((await get('/servers/27015')).status, 404)
    assert.equal((await get('/servers/27016')).status, 200)
  } finally {
    await host.detach(27015)
    await host.detach(27016)
  }
  await assert.rejects(get('/servers/27016'))
})
