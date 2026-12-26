import assert from 'node:assert/strict'
import dgram from 'node:dgram'
import { once } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { writeAmxxConfig } from '../src/games/cs16/amxx.ts'
import { notes } from '../src/games/cs16/run.ts'
import { defaults, validate } from '../src/main/config.ts'
import { createController, type Host } from '../src/main/controller.ts'
import { play, transferQueue, type Game } from '../src/main/direct.ts'
import {
  addressOf,
  BRIDGE_FILE,
  bridgeFile,
  formatBridge,
  formatHosts,
  hostsKeeper,
  HOSTS_FILE,
  isOwnAddress,
  ownAddresses,
  writeHosts
} from '../src/games/cs16/local-host.ts'

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-local-'))
type Table = Parameters<typeof ownAddresses>[0]
const table = {
  lo0: [{ address: '127.0.0.1', family: 'IPv4' }],
  en0: [
    { address: '192.168.1.20', family: 'IPv4' },
    { address: 'fe80::1', family: 'IPv6' }
  ],
  bad: [{ address: '999.1.1.1', family: 'IPv4' }, undefined]
} as unknown as Table

test("this computer's own addresses are its IPv4 ones and loopback", () => {
  assert.deepEqual([...ownAddresses(table)].sort(), ['127.0.0.1', '192.168.1.20'])
  assert.deepEqual([...ownAddresses({})], ['127.0.0.1'])
})

test('a peer is this computer when its address is loopback or one of its own', () => {
  const own = ownAddresses(table)
  for (const peer of ['127.0.0.1:5000', '127.8.9.1', '::ffff:127.0.0.1', '[::1]:443', '::1', '192.168.1.20:27005'])
    assert.equal(isOwnAddress(peer, own), true, peer)
  for (const peer of [
    '192.168.1.21:1',
    '8.8.8.8',
    '::ffff:10.0.0.5',
    '[2001:db8::1]:1',
    'nonsense',
    '',
    undefined,
    '999.1.1.1'
  ])
    assert.equal(isOwnAddress(peer, own), false, String(peer))
  assert.equal(addressOf('[::ffff:1.2.3.4]:99'), '1.2.3.4')
})

test("the plugin's two files are formatted one entry to a line", () => {
  assert.equal(
    formatHosts(ownAddresses(table)),
    "; Written by Frag16 Server: this computer's addresses.\n127.0.0.1\n192.168.1.20\n"
  )
  const lines = formatBridge(
    new Map([
      [50001, false],
      [40000, true]
    ])
  ).split('\n')
  assert.deepEqual(lines.slice(1), ['40000 1', '50001 0', ''])
})

test('the bridge file is rewritten when a port is linked and when it is released', () => {
  const dir = folder()
  const file = path.join(dir, BRIDGE_FILE)
  const link = bridgeFile(dir)
  const body = () => fs.readFileSync(file, 'utf8').split('\n').slice(1).filter(Boolean)
  const first = link(40000, true)
  const second = link(40001, false)
  assert.deepEqual(body(), ['40000 1', '40001 0'])
  first()
  first()
  assert.deepEqual(body(), ['40001 0'])
  second()
  assert.deepEqual(body(), [])
  assert.deepEqual(fs.readdirSync(dir), [BRIDGE_FILE])
})

test('the bridge file is not made without the plugin data folder, and a failed write throws', () => {
  const dir = path.join(folder(), 'missing')
  assert.doesNotThrow(() => bridgeFile(dir)(40000, true)())
  assert.equal(fs.existsSync(dir), false)
  const blocked = folder()
  fs.mkdirSync(path.join(blocked, BRIDGE_FILE))
  assert.throws(() => bridgeFile(blocked)(40000, true))
})

test("writeHosts lists this computer's addresses in the plugin's data folder", () => {
  const root = folder()
  fs.mkdirSync(path.join(root, 'cstrike'))
  writeHosts(root, ownAddresses(table))
  const file = path.join(root, 'cstrike/addons/amxmodx/data', HOSTS_FILE)
  assert.match(fs.readFileSync(file, 'utf8'), /^192\.168\.1\.20$/m)
})

test('the address list is written again only when the addresses change', () => {
  const root = folder()
  fs.mkdirSync(path.join(root, 'cstrike'))
  const file = path.join(root, 'cstrike/addons/amxmodx/data', HOSTS_FILE)
  let own = new Set(['127.0.0.1', '192.168.1.20'])
  const hosts = hostsKeeper(root, () => own)
  hosts.refresh()
  assert.match(fs.readFileSync(file, 'utf8'), /^192\.168\.1\.20$/m)
  fs.rmSync(file)
  hosts.refresh()
  assert.equal(fs.existsSync(file), false)
  own = new Set(['127.0.0.1', '192.168.1.31'])
  hosts.refresh()
  assert.equal(fs.readFileSync(file, 'utf8'), formatHosts(own))
})

test('new servers have local admins on, settings from before them keep it off, and a wrong type is refused', () => {
  const old: Record<string, unknown> = { ...defaults() }
  delete old.localAdmin
  assert.equal(defaults().localAdmin, true)
  assert.equal(validate(old).localAdmin, false)
  assert.equal(validate({ ...old, localAdmin: true }).localAdmin, true)
  assert.equal(validate({ ...old, localAdmin: false }).localAdmin, false)
  assert.throws(() => validate({ ...old, localAdmin: 'yes' }), /Invalid admin setting/)
})

test('amxx.cfg carries the local admin switch, off unless asked', () => {
  const root = folder()
  fs.mkdirSync(path.join(root, 'cstrike/addons/amxmodx/configs'), { recursive: true })
  const config = path.join(root, 'cstrike/addons/amxmodx/configs/amxx.cfg')
  const { rules, amxx } = defaults()
  writeAmxxConfig(root, rules, amxx, true)
  assert.match(fs.readFileSync(config, 'utf8'), /^frag16_local_admin 1$/m)
  writeAmxxConfig(root, rules, amxx, false)
  assert.match(fs.readFileSync(config, 'utf8'), /^frag16_local_admin 0$/m)
  writeAmxxConfig(root, rules, amxx)
  assert.match(fs.readFileSync(config, 'utf8'), /^frag16_local_admin 0$/m)
})

function engine(extra: Partial<Host> = {}) {
  const dir = folder()
  const root = path.join(dir, 'engine')
  fs.mkdirSync(path.join(root, 'cstrike'), { recursive: true })
  return { root, host: { root, file: path.join(dir, 'server.json'), bundle: null, hasTray: false, ...extra } as Host }
}

/** A game server that answers status queries. */
async function answering() {
  const socket = dgram.createSocket('udp4')
  socket.bind(0, '127.0.0.1')
  await once(socket, 'listening')
  const info = Buffer.concat([
    Buffer.from('ffffffff4931', 'hex'),
    Buffer.from('Server\0de_dust2\0cstrike\0Counter-Strike\0'),
    Buffer.from([0, 0, 0, 16])
  ])
  socket.on('message', (_, peer) => socket.send(info, peer.port, peer.address))
  return { port: socket.address().port, close: () => socket.close() }
}

test('the local admin switch is saved while stopped, and sent to the plugin as oa_local while it runs', async () => {
  const { root, host } = engine()
  const controller = createController(host)
  assert.equal(controller.settings().localAdmin, true)
  controller.handlers.localAdmin(false)
  assert.equal(controller.settings().localAdmin, false)
  assert.equal(JSON.parse(fs.readFileSync(host.file, 'utf8')).localAdmin, false)
  assert.equal(fs.existsSync(path.join(root, 'cstrike/addons')), false)
  assert.throws(() => controller.handlers.localAdmin('on'), /Expected on or off/)

  const sent: string[] = []
  fs.mkdirSync(path.join(root, 'cstrike/addons/amxmodx/configs'), { recursive: true })
  fs.writeFileSync(path.join(root, 'cstrike/addons/.frag16'), '')
  const settings = { ...controller.settings(), amxx: { enabled: true, plugins: [], options: {} } }
  controller.server.run = {
    settings,
    notes: notes({ amxxLoaded: true }),
    link: { send: (line: string) => sent.push(line), close: () => {} }
  } as never
  try {
    controller.server.update('Online')
    controller.handlers.localAdmin(true)
    assert.ok(sent.includes('oa_local 1'))
    assert.match(fs.readFileSync(path.join(root, 'cstrike/addons/amxmodx/data', HOSTS_FILE), 'utf8'), /^127\.0\.0\.1$/m)
    controller.handlers.localAdmin(false)
    assert.equal(sent.at(-1), 'oa_local 0')
    // Not answering, the game can't be told: it is once it answers again, and only once.
    sent.length = 0
    controller.server.update('No response')
    controller.handlers.localAdmin(true)
    controller.handlers.localAdmin(false)
    assert.equal(sent.length, 0)
    const game = await answering()
    try {
      await controller.server.poll(controller.server.run!, game.port)
      await controller.server.poll(controller.server.run!, game.port)
    } finally {
      game.close()
    }
    assert.deepEqual(
      sent.filter(line => line.startsWith('oa_local')),
      ['oa_local 0']
    )
  } finally {
    // Online, the server opened its game port: close it, or the test run never ends.
    controller.server.run = null
    await controller.close()
  }
})

test("a Docker host can't turn local admin on, however it is asked", () => {
  const { host } = engine({ fixed: { localAdmin: false }, install: 'docker' })
  const controller = createController(host)
  assert.equal(controller.settings().localAdmin, false)
  assert.throws(() => controller.handlers.localAdmin(true), /can't tell which players/)
  assert.equal(controller.settings().localAdmin, false)
})

// A web player's WebTransport session, with the datagrams the bridge reads from the browser.
function fakeSession(peerAddress: string | undefined, packets: Uint8Array[]) {
  let close = () => {}
  const closed = new Promise<void>(resolve => (close = resolve))
  const pending = [...packets]
  return {
    peerAddress,
    closed,
    state: 'connected',
    close,
    datagrams: {
      createWritable: () => ({ getWriter: () => ({ write: async () => {} }) }),
      readable: {
        getReader: () => ({
          read: async () =>
            pending.length ? { done: false, value: pending.shift() } : { done: true, value: undefined }
        })
      }
    }
  }
}

// One packet, in the bridge's framing: id, fragment, count, then the game's bytes.
const packet = Uint8Array.of(0, 1, 0, 1, 7)

async function bridged(t: TestContext, peer: string | undefined, game: Partial<Game>) {
  const server = dgram.createSocket('udp4')
  // Closed even when the test fails: an open socket would keep the test run from ending.
  t.after(() => server.close())
  server.bind(0, '127.0.0.1')
  await once(server, 'listening')
  const seen: { port: number }[] = []
  server.on('message', (_, remote) => seen.push({ port: remote.port }))
  const session = fakeSession(peer, [packet])
  const whole = { sessions: new Set(), ...game } as Game
  const done = play(session as never, (server.address() as { port: number }).port, undefined, transferQueue(1), whole)
  return { done, seen, server }
}

test("the bridge lists a web player's port before it forwards their first packet, and forgets it when they leave", async t => {
  const events: string[] = []
  const ports: number[] = []
  const run = await bridged(t, '127.0.0.1:50000', {
    own: () => ownAddresses(table),
    link: (port, host) => {
      events.push(`link ${host}`)
      ports.push(port)
      return () => events.push('release')
    }
  })
  await Promise.all([once(run.server, 'message'), run.done])
  assert.equal(run.seen.length, 1)
  assert.equal(run.seen[0]?.port, ports[0])
  assert.deepEqual(events, ['link true', 'release'])
})

test('only a browser on this computer is a host; others and unknown peers are not', async t => {
  const flags: boolean[] = []
  for (const peer of ['203.0.113.9:4433', '192.168.1.20:4433', undefined]) {
    const run = await bridged(t, peer, {
      own: () => ownAddresses(table),
      link: (_, host) => {
        flags.push(host)
        return () => {}
      }
    })
    await run.done
  }
  assert.deepEqual(flags, [false, true, false])
})

test('a session whose port cannot be listed is refused before anything is forwarded', async t => {
  const run = await bridged(t, '127.0.0.1:50000', {
    own: () => ownAddresses(table),
    link: () => {
      throw Error('disk full')
    }
  })
  await assert.rejects(run.done, /disk full/)
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(run.seen.length, 0)
})
