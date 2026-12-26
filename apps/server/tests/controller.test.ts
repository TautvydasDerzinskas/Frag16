import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import net, { type AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { defaults } from '../src/main/config.ts'
import { createController, type Host } from '../src/main/controller.ts'
import { ENGINE_PIN } from '../src/main/engine-pin.ts'
import { build, RELEASE_FILE } from '../src/main/runtime.ts'
import { createUpdates } from '../src/main/updates.ts'
import { channels } from '../src/shared/types.ts'

function host(extra: Partial<Host> = {}): Host {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-controller-'))
  return {
    root: path.join(folder, 'engine'),
    file: path.join(folder, 'server.json'),
    bundle: null,
    hasTray: false,
    ...extra
  }
}

test('the controller hands the host the address and log lines as text to copy', () => {
  const controller = createController(host())
  assert.equal(controller.handlers.copy('address'), `127.0.0.1:${defaults().port}`)
  const text = String(controller.handlers.copy('logs'))
  assert.match(text, /Frag16 Server initialized\./)
  assert.equal(text.split('\n').length, controller.server.logs.length)
})

// A container decides where the game data is and that the server listens on every interface; a saved settings file
// from elsewhere can't change either.
test("a host's fixed settings hold over the saved ones", () => {
  const settings = host()
  fs.writeFileSync(settings.file, JSON.stringify({ ...defaults(), lan: false, folder: '/somewhere/else' }))
  const controller = createController({ ...settings, fixed: { lan: true, folder: '/data/game' } })
  assert.equal(controller.settings().lan, true)
  assert.equal(controller.settings().folder, '/data/game')
  assert.equal(controller.snapshot().settings.folder, '/data/game')
})

test('a host with no folder picker keeps the game data it started with', async () => {
  const controller = createController(host())
  await assert.rejects(
    Promise.resolve().then(() => controller.handlers.browse(undefined)),
    /keeps its game data/
  )
})

test('the game data found without asking is used only when nothing was saved', () => {
  const found = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-game-'))
  assert.equal(createController(host({ defaultFolder: found })).settings().folder, found)
  const saved = host({ defaultFolder: found })
  fs.writeFileSync(saved.file, JSON.stringify({ ...defaults(), folder: '' }))
  assert.equal(createController(saved).settings().folder, '')
})

test('a closed controller starts nothing more', async () => {
  const controller = createController(host())
  assert.equal(controller.active(), false)
  await controller.close()
  assert.throws(() => controller.handlers.start(undefined), /Wait for the current operation to finish/)
})

// Several servers in one container share one version check: the container starts and stops it, not each server.
test('a shared version check is left to the host to start and stop', async () => {
  const settings = host()
  const calls: string[] = []
  const shared = createUpdates({
    file: path.join(path.dirname(settings.file), 'updates.json'),
    version: '1.0.0',
    install: 'docker',
    changed: () => {}
  })
  const controller = createController({
    ...settings,
    updates: { ...shared, start: () => calls.push('start'), stop: () => calls.push('stop') }
  })
  assert.equal(controller.snapshot().updates.running, '1.0.0')
  await controller.close()
  assert.deepEqual(calls, [])
})

test("another server's port is asked about only when the port changes", () => {
  const asked: number[] = []
  const controller = createController(
    host({
      portProblem: port => {
        asked.push(port)
        return `Zombies uses ${port}.`
      }
    })
  )
  // Saving the same port leaves the other servers out of it: whatever else a build without plugins refuses, it
  // is not a clash.
  try {
    controller.handlers.save(controller.settings())
  } catch (error) {
    assert.doesNotMatch(String(error), /Zombies/)
  }
  assert.deepEqual(asked, [])
  assert.throws(() => controller.handlers.save({ ...controller.settings(), port: 27016 }), /Zombies uses 27016\./)
  assert.deepEqual(asked, [27016])
})

/** A stand-in for SteamCMD, run by Node: it reports progress, then writes the files that make a game folder. */
function fakeSteam(): string[] {
  const script = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-steamcmd-')), 'steamcmd.cjs')
  fs.writeFileSync(
    script,
    `
const fs = require('node:fs'), path = require('node:path')
const args = process.argv.slice(2)
const dir = args[args.indexOf('+force_install_dir') + 1]
console.log(' Update state (0x61) downloading, progress: 50.00 (300 / 600)')
for (const file of ['valve/gfx.wad', 'cstrike/liblist.gam']) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
  fs.writeFileSync(path.join(dir, file), '')
}
`
  )
  return [process.execPath, script]
}

test('a host with SteamCMD downloads the missing game data into its folder, reporting progress', async () => {
  const settings = host()
  const folder = path.join(path.dirname(settings.file), 'game')
  const controller = createController({ ...settings, steam: fakeSteam(), fixed: { folder, lan: true } })
  assert.deepEqual(controller.snapshot().gameData, { found: false, steam: true, downloading: false })
  const progress: unknown[] = []
  controller.server.on('progress', value => progress.push(value))
  const snapshot = (await controller.handlers.downloadGame(undefined)) as ReturnType<typeof controller.snapshot>
  assert.deepEqual(snapshot.gameData, { found: true, steam: true, downloading: false })
  assert.deepEqual(progress, [{ stage: 'downloading', done: 300, total: 600 }, null])
  assert.ok(controller.server.logs.some(entry => entry.message === 'Counter-Strike 1.6 game files downloaded.'))
})

test('a host without SteamCMD says to bring the game data, and never runs it', async () => {
  const controller = createController(host())
  assert.equal(controller.snapshot().gameData.steam, false)
  await assert.rejects(
    Promise.resolve().then(() => controller.handlers.downloadGame(undefined)),
    /cannot download game data/
  )
})

/** A free TCP port on loopback. */
async function freePort(): Promise<number> {
  const server = net.createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  await new Promise(resolve => server.close(resolve))
  return port
}

/** A stand-in for frag16.com's registry that lists every server and notes each request's method. */
async function fakeRegistry() {
  const methods: string[] = []
  const server = http.createServer((request, response) => {
    methods.push(request.method ?? '')
    request.resume()
    request.on('end', () => {
      if (request.method === 'DELETE') response.writeHead(204).end()
      else {
        response.writeHead(201, { 'Content-Type': 'application/json' })
        response.end(
          JSON.stringify({ id: 'k3x9k3x9k3', token: 'secret-token-0123456789', interval: 1800, address: '203.0.113.7' })
        )
      }
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/servers`
  return { url, methods, close: () => new Promise(resolve => server.close(resolve)) }
}

async function until(condition: () => boolean): Promise<void> {
  for (let tries = 0; !condition(); tries++) {
    if (tries > 200) throw Error('timed out')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

const online = { name: 'Frag16 Classic', map: 'de_dust2', players: 0, bots: 0, slots: 16 }

test('only a server set to be listed goes on frag16.com, while it is online', async () => {
  const registry = await fakeRegistry()
  const unlisted = host({ registry: registry.url })
  fs.writeFileSync(unlisted.file, JSON.stringify({ ...defaults(), lan: true, listed: false, port: await freePort() }))
  const listed = host({ registry: registry.url, version: '0.1.0' })
  fs.writeFileSync(listed.file, JSON.stringify({ ...defaults(), lan: true, listed: true, port: await freePort() }))
  const quiet = createController(unlisted)
  const controller = createController(listed)
  try {
    quiet.server.update('Online', online)
    await new Promise(resolve => setTimeout(resolve, 50))
    assert.deepEqual(registry.methods, [], 'an unlisted server never contacts the registry')
    assert.equal(quiet.snapshot().listing, undefined)

    const refreshed: unknown[] = []
    controller.server.on('refresh', (snapshot: { listing?: unknown }) => refreshed.push(snapshot.listing))
    controller.server.update('Starting')
    assert.deepEqual(registry.methods, [], 'a starting server is not listed yet')
    controller.server.update('Online', online)
    await until(() => controller.snapshot().listing?.status === 'listed')
    assert.deepEqual(registry.methods, ['POST'])
    assert.deepEqual(refreshed.at(-1), { status: 'listed', text: 'Listed on frag16.com' }, 'the window hears of it')

    controller.server.update('Offline')
    await until(() => registry.methods.length === 2)
    assert.deepEqual(registry.methods, ['POST', 'DELETE'])
    assert.equal(controller.snapshot().listing, undefined)
  } finally {
    // Closing takes a server off the list and closes its status listener, so a failed check can't leave one open.
    await Promise.all([quiet.close(), controller.close()])
    await registry.close()
  }
})

/** A listed server's controller on a free port, with a map pack, a console that notes what it's sent, and the registry. */
async function listedServer() {
  const registry = await fakeRegistry()
  const setup = host({ registry: registry.url, version: '0.1.0' })
  const pack = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-pack-'))
  fs.mkdirSync(path.join(pack, 'cstrike', 'maps'), { recursive: true })
  fs.writeFileSync(path.join(pack, 'cstrike', 'maps', 'csgo_mirage.bsp'), 'mirage')
  const port = await freePort()
  fs.writeFileSync(setup.file, JSON.stringify({ ...defaults(), lan: true, listed: true, port }))
  const controller = createController({ ...setup, pack })
  const sent: string[] = []
  controller.server.run = {
    settings: controller.settings(),
    link: { send: (line: string) => sent.push(line), close: () => {} }
  } as never
  return {
    controller,
    registry,
    port,
    sent,
    close: async () => {
      await controller.close()
      await registry.close()
      fs.rmSync(pack, { recursive: true, force: true })
    }
  }
}

test("an online server gives players' games its maps' files on its game port, at the address it's listed at", async () => {
  const { controller, registry, port, sent, close } = await listedServer()
  try {
    controller.server.update('Online', online)
    await until(() => sent.length > 0)
    assert.deepEqual(sent, [`sv_downloadurl "http://203.0.113.7:${port}/"`], 'once frag16.com says the address')
    assert.deepEqual(registry.methods, ['POST'])
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/maps/csgo_mirage.bsp`)).text(), 'mirage')
    assert.equal((await fetch(`http://127.0.0.1:${port}/server.cfg`)).status, 404)

    controller.server.update('Offline')
    await until(() => registry.methods.length === 2)
    await assert.rejects(fetch(`http://127.0.0.1:${port}/maps/csgo_mirage.bsp`), 'the game port closed with the server')
  } finally {
    await close()
  }
})

test("a game port another program holds is reported, and the server isn't listed", async () => {
  const { controller, registry, port, sent, close } = await listedServer()
  const blocker = net.createServer()
  await new Promise<void>(resolve => blocker.listen(port, '0.0.0.0', resolve))
  try {
    controller.server.update('Online', online)
    await until(() => controller.snapshot().listing?.status === 'problem')
    const messages = controller.server.logs.map(entry => entry.message)
    assert.ok(messages.includes(`TCP port ${port} is in use, so players' games download maps from the server slowly.`))
    assert.ok(messages.includes(`TCP port ${port} is in use, so frag16.com can't check this server.`))
    assert.deepEqual(registry.methods, [])
    assert.deepEqual(sent, [], 'the engine sends the files itself')
  } finally {
    blocker.close()
    await close()
  }
})

test('the game port opens on the port the engine runs on, not one saved since', async () => {
  const { controller, port: saved, sent, close } = await listedServer()
  const port = await freePort()
  const run = controller.server.run
  assert.ok(run)
  run.settings = { ...run.settings, port }
  try {
    controller.server.update('Online', online)
    await until(() => sent.length > 0)
    assert.deepEqual(sent, [`sv_downloadurl "http://203.0.113.7:${port}/"`])
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/maps/csgo_mirage.bsp`)).text(), 'mirage')
    await assert.rejects(fetch(`http://127.0.0.1:${saved}/maps/csgo_mirage.bsp`))
  } finally {
    await close()
  }
})

test('a host hears of an outdated engine, and an up-to-date one is not downloaded again', { skip: !build }, async t => {
  assert.ok(build)
  const settings = host()
  for (const file of [build[2], 'cstrike/dlls/' + build[3]]) {
    fs.mkdirSync(path.join(settings.root, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(settings.root, file), 'old')
  }
  const fetched = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }))
  const controller = createController(settings)
  assert.equal(controller.snapshot().engineOutdated, true)
  assert.match(String(controller.handlers.copy('logs')), /An engine update is ready/)
  await assert.rejects(Promise.resolve(controller.handlers.updateEngine(undefined)), /HTTP 503/)
  assert.equal(controller.snapshot().installed, true)
  assert.equal(controller.snapshot().engineOutdated, true)

  fs.writeFileSync(path.join(settings.root, RELEASE_FILE), ENGINE_PIN.release)
  fetched.mock.resetCalls()
  await controller.handlers.updateEngine(undefined)
  assert.equal(controller.snapshot().engineOutdated, false)
  assert.equal(fetched.mock.callCount(), 0)
})

test("every call a page makes has a handler: the controller's own or its game's", async () => {
  const controller = createController(host())
  for (const name of channels) assert.equal(typeof controller.handlers[name], 'function', name)
  // Counter-Strike's own: the admin plugin's list, and what its pages get beyond the common snapshot.
  assert.deepEqual(await controller.handlers.admins(undefined), { admins: [], invites: [], bans: [] })
  const snapshot = controller.snapshot()
  assert.ok(Array.isArray(snapshot.catalog) && snapshot.catalog.length > 0)
  assert.equal(snapshot.botsInstalled, false)
  assert.ok(snapshot.maps.includes(snapshot.settings.map))
  await controller.close()
})

test("the log names the server's engine and game as its driver does", async () => {
  const controller = createController(host())
  const lines = controller.server.logs.map(entry => entry.message)
  assert.ok(lines.includes('Install the Xash3D engine under Game files.'))
  assert.ok(lines.some(line => line.startsWith('Choose the folder with the game files first')))
  await controller.close()
})
