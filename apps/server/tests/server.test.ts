import assert from 'node:assert/strict'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import dgram from 'node:dgram'
import { once } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import {
  available,
  bloodPlugin,
  botsPlugin,
  bundleName,
  catalog,
  gamedata,
  gamedataMismatch,
  gameLibrary,
  gameRevision,
  gunLevels,
  mapChangePlugin,
  mapList,
  optionCvars,
  prepare,
  rulesPlugin,
  smokePlugin,
  smokeSprite,
  sounds,
  supported,
  validateAmxx,
  warmupPlugin,
  war3Config
} from '../src/games/cs16/amxx.ts'
import { advertConfig, advertSpots, advertSprite, spriteName } from '../src/main/advert.ts'
import { defaults, saveAndRefresh, saveSettings, validate } from '../src/main/config.ts'
import { stdioLink } from '../src/main/console.ts'
import { library, metamodPlatform, moduleFile } from '../src/games/cs16/libraries.ts'
import { plan, refreshConfig } from '../src/games/cs16/launch.ts'
import { checkPort } from '../src/main/console.ts'
import { parseInfo, parsePlayers, queryPlayers } from '../src/games/cs16/query.ts'
import { botPath, build } from '../src/main/runtime.ts'
import { type Run, schedule, Server } from '../src/main/server.ts'
import { type Cs16Notes, notes } from '../src/games/cs16/run.ts'
import { climb, climbs, killXp, quickXp, savedXp } from '../src/games/cs16/war3.ts'
import * as zombie from '../src/games/cs16/zombie.ts'
import { defaultRules } from '../src/games/cs16/options.ts'
import { PALETTE_SIZE, writeSprite } from '../src/shared/sprite.ts'
import { STOCK_MAPS } from '../src/games/cs16/maps.ts'
import { choiceClimbs, choiceCvars, chosen, climbKey, pluginSettings, withOption } from '../src/games/cs16/plugins.ts'

const REVISION = '29594522d2426af66cf18f9e5a0f4b3aee21bd95'

/** A game library that names the ReGameDLL commit it was built from, as the CS16Client build does. */
function fakeGame(root: string, revision = REVISION.slice(0, 7)): void {
  fs.mkdirSync(path.join(root, path.dirname(gameLibrary)), { recursive: true })
  fs.writeFileSync(
    path.join(root, gameLibrary),
    `\0\0Build from: https://github.com/Vladislav4KZ/ReGameDLL_CS/commit/${revision}\0\0`
  )
}

// Zombie Plague's plugin list as the release writes it: sections, comments and plugins turned off.
const ZOMBIE_LIST = '; Engine\r\n\r\nzp50_core.amxx\r\n;zp50_rewards_money.amxx\r\nzp50_class_zombie.amxx debug\r\n'

function fakeBundle(t: TestContext): string {
  const bundle = temp(t)
  fs.writeFileSync(path.join(bundle, 'regamedll.txt'), REVISION + '\n')
  const list = path.join(bundle, zombie.folder, zombie.list)
  fs.mkdirSync(path.dirname(list), { recursive: true })
  fs.writeFileSync(list, ZOMBIE_LIST)
  for (const file of [
    library('metamod'),
    library('amxmodx'),
    rulesPlugin,
    mapChangePlugin,
    warmupPlugin,
    bloodPlugin,
    botsPlugin,
    smokePlugin,
    smokeSprite,
    ...catalog.map(p => p.id + '.amxx'),
    moduleFile('csx'),
    'csstats.amxx',
    'statsx.txt',
    ...gamedata,
    'source/ultimate_sounds.txt',
    ...sounds.map(file => 'source/sounds/' + file),
    ...zombie.required(bundle).filter(file => !file.endsWith(zombie.list))
  ]) {
    fs.mkdirSync(path.join(bundle, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(bundle, file), 'test')
  }
  // The advertisement's sprite is read for its size, so it is a real one: 8 x 4 pixels.
  fs.writeFileSync(
    path.join(bundle, advertSprite),
    writeSprite({ width: 8, height: 4, frames: [new Uint8Array(32)], palette: new Uint8Array(PALETTE_SIZE * 3) })
  )
  fs.mkdirSync(path.join(bundle, path.dirname(advertSpots)), { recursive: true })
  fs.writeFileSync(path.join(bundle, advertSpots), ADVERT_SPOTS)
  return bundle
}

const ADVERT_SPOTS =
  '[cs_office]\n1 2 3 0 0 0 64 32\n[de_dust2]\n-1024 512 128.5 0 90 0 256 128\n100 0 0 0 180 0 128 128\n'

function temp(t: TestContext): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}

test('settings round-trip and reject command injection and malformed rotations', t => {
  const file = path.join(temp(t), 'server.json')
  const settings = { ...defaults(), name: 'Žaidimų serveris', rotate: true }
  saveSettings(file, settings)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), settings)
  for (const bad of [
    { slots: 33 },
    { port: 0 },
    { port: 27100.5 },
    { lan: 1 },
    { name: 'x;quit' },
    { name: 'x"\nquit' },
    { map: '../custom' },
    { pool: [] },
    { pool: [settings.pool[0], settings.pool[0]] },
    { pool: [settings.pool[0], { map: 'cs_office', minutes: 181 }] }
  ]) {
    assert.throws(() => saveSettings(file, { ...settings, ...bad }))
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), settings)
})

test('Xash launch binds locally, writes only its own config and checks every map', { skip: !build }, t => {
  assert.ok(build)
  const root = temp(t)
  const folder = temp(t)
  const settings = { ...defaults(), folder }
  assert.throws(() => plan(settings, root), /Missing/)
  for (const file of ['valve/gfx.wad', 'cstrike/liblist.gam', 'cstrike/maps/de_dust2.bsp']) {
    fs.mkdirSync(path.join(folder, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(folder, file), '')
  }
  fs.mkdirSync(path.join(root, 'cstrike/dlls'), { recursive: true })
  fs.writeFileSync(path.join(root, build[2]), '')
  fs.writeFileSync(path.join(root, 'cstrike/dlls', build[3]), '')
  const bundle = fakeBundle(t)
  const launch = plan(settings, root, bundle)
  assert.equal(launch.args.includes('-dll'), supported)
  if (supported) {
    // The admin plugin's map list: the maps a Classic server offers that this build can run, after a comment. Without
    // the map pack, that's the stock maps.
    const list = fs
      .readFileSync(path.join(root, 'cstrike/addons/amxmodx/data', mapList), 'utf8')
      .trim()
      .split('\n')
    assert.deepEqual(list.slice(1), STOCK_MAPS)
    assert.match(list[0] ?? '', /^;/)
  }
  assert.ok(launch.args.includes('127.0.0.1'))
  assert.ok(launch.args.includes('-noip6'))
  assert.ok(launch.args.includes('-dedicated'))
  assert.ok(!fs.existsSync(path.join(folder, 'cstrike/server.cfg')))
  assert.match(fs.readFileSync(path.join(root, 'cstrike/server.cfg'), 'utf8'), /hostname "My CS 1.6 Server"/)
  assert.throws(() => plan({ ...settings, rotate: true }, root), /de_inferno/)
  assert.ok(plan({ ...settings, lan: true }, root, bundle).args.includes('0.0.0.0'))
  // Unlisted, the engine keeps to private networks; listed, it joins the master servers and takes anyone.
  const cvars = (args: string[]) => ['+sv_lan', '+public'].map(name => args[args.indexOf(name) + 1])
  assert.deepEqual(cvars(launch.args), ['1', '0'])
  const listed = plan({ ...settings, lan: true, listed: true }, root, bundle)
  assert.deepEqual(cvars(listed.args), ['0', '1'])
  const config = fs.readFileSync(path.join(root, 'cstrike/server.cfg'), 'utf8').split('\n')
  assert.ok(config.includes('sv_lan 0') && config.includes('public 1'), 'a new map keeps the listing')
  assert.equal(launch.bots, false)
  // Only a bundle with debug symbols (the Windows one) points the engine's crash handler at them.
  assert.equal(launch.options.env._NT_SYMBOL_PATH, process.env._NT_SYMBOL_PATH)
  fs.mkdirSync(path.join(bundle, 'symbols'))
  const symbols = plan(settings, root, bundle).options.env._NT_SYMBOL_PATH ?? ''
  assert.equal(symbols.split(';')[0], path.join(bundle, 'symbols'))
})

test('a launch loads YaPB after AMX Mod X when it is installed', { skip: !build || !botPath }, t => {
  assert.ok(build && botPath)
  const root = temp(t)
  const folder = temp(t)
  for (const file of ['valve/gfx.wad', 'cstrike/liblist.gam', 'cstrike/maps/de_dust2.bsp']) {
    fs.mkdirSync(path.join(folder, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(folder, file), '')
  }
  fakeGame(root)
  // This platform's game library, which is also the one AMX Mod X reads.
  fs.writeFileSync(path.join(root, 'cstrike/dlls', build[3]), '')
  fs.writeFileSync(path.join(root, build[2]), '')
  fs.writeFileSync(path.join(root, 'cstrike', botPath), '')
  const launch = plan({ ...defaults(), folder }, root, fakeBundle(t))
  assert.equal(launch.bots, true)
  if (supported) {
    const plugins = fs.readFileSync(path.join(root, 'cstrike/addons/metamod/plugins.ini'), 'utf8').trim().split('\n')
    assert.deepEqual(plugins, [
      `${metamodPlatform()} addons/amxmodx/dlls/${library('amxmodx')}`,
      `${metamodPlatform()} ${botPath}`
    ])
  } else {
    assert.deepEqual(launch.args.slice(0, 2), ['-dll', botPath])
  }
})

test('rotation uses the current map time, wraps and supports manual maps', () => {
  const settings = defaults()
  assert.deepEqual(schedule(settings, 'de_dust2', 0), {})
  settings.rotate = true
  const [first] = settings.pool
  assert.ok(first)
  first.minutes = 1
  assert.deepEqual(schedule(settings, 'de_dust2', 4000), { next: 'de_inferno', until: 64000 })
  assert.deepEqual(schedule(settings, 'de_nuke', 2000), { next: 'de_dust2', until: 1202000 })
  assert.equal(schedule(settings, 'cs_office', 0).next, 'de_dust2')
})

test('server info identifies CS and ignores incomplete packets', () => {
  const packet = Buffer.concat([
    Buffer.from('ffffffff4931', 'hex'),
    Buffer.from('Server\0de_dust2\0cstrike\0Counter-Strike\0'),
    Buffer.from([0, 0, 3, 16])
  ])
  assert.deepEqual(parseInfo(packet), { name: 'Server', map: 'de_dust2', players: 3, slots: 16 })
  for (let i = 0; i < packet.length; i++) assert.equal(parseInfo(packet.subarray(0, i)), undefined)
  // Xash3D goes on with how many of the players are bots.
  assert.equal(parseInfo(Buffer.concat([packet, Buffer.from([2, 0x64, 0x6d])]))?.bots, 2)
})

test('UDP challenge, player details, negative scores and bot times', async t => {
  const socket = dgram.createSocket('udp4')
  t.after(() => socket.close())
  socket.bind(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await assert.rejects(checkPort(port, false), /unavailable/)
  function player(id: number, name: string, score: number, time: number): Buffer {
    const data = Buffer.alloc(8)
    data.writeInt32LE(score)
    data.writeFloatLE(time, 4)
    return Buffer.concat([Buffer.from([id]), Buffer.from(name + '\0'), data])
  }
  const response = Buffer.concat([
    Buffer.from('ffffffff4402', 'hex'),
    player(0, 'Test Player', -2, 125.9),
    player(1, 'Bot', 3, -1)
  ])
  assert.equal(parsePlayers(response.subarray(0, -1)), undefined)
  socket.on('message', (message, peer) => {
    const next = message.toString('hex') === 'ffffffff55ffffffff' ? Buffer.from('ffffffff4101020304', 'hex') : response
    socket.send(next, peer.port, peer.address)
  })
  assert.deepEqual(await queryPlayers(port), [
    { name: 'Test Player', score: -2, seconds: 125 },
    { name: 'Bot', score: 3, seconds: -1 }
  ])
})

test('rotation sends one schedule, cancels it on edits and uses timed warnings for continuous modes', async t => {
  const socket = dgram.createSocket('udp4')
  t.after(() => socket.close())
  socket.bind(0, '127.0.0.1')
  await once(socket, 'listening')
  const info = Buffer.concat([
    Buffer.from('ffffffff4931', 'hex'),
    Buffer.from('Server\0de_dust2\0cstrike\0Counter-Strike\0'),
    Buffer.from([0, 0, 0, 16, 0])
  ])
  const players = Buffer.from('ffffffff4400', 'hex')
  socket.on('message', (message, peer) => socket.send(message[4] === 0x55 ? players : info, peer.port, peer.address))
  const port = socket.address().port
  const settings = defaults()
  settings.rotate = true
  settings.amxx.enabled = true
  const first = settings.pool[0]
  assert.ok(first)
  first.minutes = 1
  const due = Date.now() - 1000
  const folder = temp(t)
  for (const file of ['valve/gfx.wad', 'cstrike/liblist.gam', 'cstrike/maps/de_inferno.bsp']) {
    fs.mkdirSync(path.join(folder, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(folder, file), '')
  }
  settings.folder = folder

  const makeRun = (ready: boolean, sent: string[]): Run & { notes: Cs16Notes } => ({
    settings,
    notes: notes({ readyPlugins: new Set(ready ? ['frag16_mapchange'] : []) }),
    child: {} as NonNullable<Run['child']>,
    map: 'de_dust2',
    mapSince: due - 60_000,
    link: { send: command => sent.push(command), close: () => {} }
  })

  const sent: string[] = []
  const server = new Server(() => ({ file: '', args: [], options: { cwd: os.tmpdir(), env: process.env } }))
  const run = makeRun(true, sent)
  server.run = run
  server.update('Online')
  await server.poll(run, port)
  await server.poll(run, port)
  assert.deepEqual(sent, [`frag16_rotation de_inferno ${Math.ceil(due / 1000)} 0`])
  server.configure({ ...settings, rotate: false })
  await server.poll(run, port)
  assert.equal(sent.at(-1), 'frag16_rotation')
  assert.equal(sent.length, 2)

  for (const mode of ['csdm', 'gungame'] as const) {
    server.configure({ ...settings, amxx: defaults(mode).amxx })
    await server.poll(run, port)
    assert.match(sent.at(-1)!, /^frag16_rotation de_inferno [0-9]+ 1$/)
    server.configure({ ...settings, rotate: false })
  }
  assert.ok(!sent.some(command => command.startsWith('changelevel ')))

  // The host may not hear the ready line until after the first poll. Never rotate
  // under connected players while the plugin is missing, even past the deadline.
  info[info.length - 3] = 1
  const waiting: string[] = []
  const pending = makeRun(false, waiting)
  server.run = pending
  await server.poll(pending, port)
  assert.deepEqual(waiting, [])
  assert.match(server.logs.at(-1)?.message ?? '', /Rotation paused/)
  pending.notes.readyPlugins.add('frag16_mapchange')
  await server.poll(pending, port)
  assert.deepEqual(waiting, [`frag16_rotation de_inferno ${Math.ceil(due / 1000)} 0`])
})

test('a new game restarts the map clock and the rotation deadline', async t => {
  const settings = defaults()
  settings.rotate = true
  settings.amxx.enabled = true
  const first = settings.pool[0]
  assert.ok(first)
  first.minutes = 30
  const old = Date.now() - 3_600_000
  const sent: string[] = []
  const run: Run & { notes: Cs16Notes } = {
    settings,
    notes: notes({ readyPlugins: new Set(['frag16_mapchange']), rotation: 'frag16_rotation de_inferno 1 0' }),
    child: {} as NonNullable<Run['child']>,
    map: 'de_dust2',
    mapSince: old,
    link: { send: command => sent.push(command), close: () => {} }
  }
  const server = new Server(() => ({ file: '', args: [], options: { cwd: os.tmpdir(), env: process.env } }))
  server.run = run
  t.after(() => server.configure({ ...settings, rotate: false }))

  server.heard(run, '[Frag16] Something else')
  assert.equal(run.mapSince, old)
  assert.equal(run.notes.rotation, 'frag16_rotation de_inferno 1 0')

  const before = Date.now()
  server.heard(run, '[12:00:00] [Frag16] New game')
  assert.ok(run.mapSince !== undefined && run.mapSince >= before)
  assert.equal(run.notes.rotation, undefined)

  // The rest of the console's output still counts.
  server.heard(run, '-------- Mapchange to de_nuke --------')
  assert.equal(run.notes.readyPlugins.size, 0)
})

test('server rejects arbitrary commands and duplicate starts, and cleans up on stop', async t => {
  const server = new Server(() => ({
    file: process.execPath,
    args: ['-e', 'process.stdin.once("data", () => process.exit())'],
    options: { cwd: os.tmpdir(), env: process.env }
  }))
  t.after(() => server.stop())
  await server.start({ ...defaults(), port: 0 })
  await assert.rejects(server.start(defaults()), /already/)
  server.update('Online')
  assert.throws(() => server.command('say hi;quit'))
  assert.throws(() => server.command('changelevel de_nuke\nquit'))
  await server.stop()
  assert.equal(server.state.status, 'Offline')
  assert.equal(server.run, null)
})

// The plugin settings a new server has: each setting's default.
const defaultOptions = {
  zombie_plague: { modes: 'all' },
  war3ft: { xp: 'quick', rate: 'normal', start: '0' },
  frag16_csdm: { mode: 'ffa' },
  frag16_gungame: { mode: 'ffa', kills: '2' },
  ping_kicker: { limit: '200' },
  frag16_advert: { picture: '' }
}

test('new and existing profiles enforce required plugins and only known plugin IDs are accepted', () => {
  const { amxx, ...old } = defaults()
  const expected = supported ? ['ultimate_sounds', 'statsx', 'votekick', 'nadedrop', 'frag16_admin'] : []
  assert.deepEqual(amxx, { enabled: supported, plugins: expected, options: defaultOptions })
  assert.deepEqual(validate(old).amxx, amxx)
  assert.deepEqual(validate({ ...old, amxx: { enabled: false, plugins: [] } }).amxx, amxx)
  assert.deepEqual(validate({ ...old, amxx: { enabled: true, plugins: ['zombie_plague'] } }).amxx.plugins, [
    'ultimate_sounds',
    'statsx',
    'votekick',
    'nadedrop',
    'frag16_admin',
    'zombie_plague'
  ])
  assert.deepEqual(
    validate({ ...old, amxx: { enabled: true, plugins: ['ultimate_sounds', 'welcome'] } }).amxx.plugins,
    ['ultimate_sounds', 'statsx', 'votekick', 'nadedrop', 'frag16_admin', 'welcome']
  )
  assert.deepEqual(
    validate({ ...old, amxx: { enabled: supported, plugins: [...expected, 'serverinfo'] } }).amxx.plugins,
    expected,
    'saved settings no longer load the removed plugin'
  )
  for (const invalid of [
    null,
    {},
    { enabled: 1, plugins: [] },
    { enabled: true, plugins: ['welcome', 'welcome'] },
    { enabled: true, plugins: ['../other'] },
    { enabled: true, plugins: ['welcome\nother'] }
  ]) {
    assert.throws(() => validate({ ...old, amxx: invalid }), /AMX/)
  }
  assert.deepEqual(validate({ ...old, amxx: { ...amxx, plugins: ['welcome'] } }).amxx.plugins, [...expected, 'welcome'])
})

// Metamod loads the game library this platform's engine runs, then the AMX Mod X core built for it.
test("Metamod loads this platform's game library and AMX Mod X core", t => {
  const root = temp(t)
  fakeGame(root)
  prepare(root, fakeBundle(t), { enabled: true, plugins: [] })
  const metamod = (file: string) => fs.readFileSync(path.join(root, 'cstrike/addons/metamod', file), 'utf8').trim()
  assert.equal(metamod('config.ini'), 'gamedll dlls/' + path.basename(gameLibrary))
  assert.equal(gameLibrary, 'cstrike/dlls/' + (build?.[3] ?? 'cs_arm64.dylib'))
  assert.equal(metamod('plugins.ini'), `${metamodPlatform()} addons/amxmodx/dlls/${library('amxmodx')}`)
})

test('the high ping kicker is off until chosen, and tells the limits its plugin starts with', t => {
  const plugin = catalog.find(p => p.id === 'ping_kicker')
  assert.ok(plugin)
  assert.equal(plugin.required ?? false, false)
  assert.equal(plugin.tier, undefined)
  assert.equal(defaults().amxx.plugins.includes('ping_kicker'), false)

  const root = temp(t)
  fakeGame(root)
  prepare(root, fakeBundle(t), validateAmxx({ enabled: true, plugins: ['ping_kicker'] }))
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  assert.match(fs.readFileSync(path.join(amx, 'configs/plugins.ini'), 'utf8'), /^ping_kicker\.amxx$/m)
  assert.ok(fs.existsSync(path.join(amx, 'plugins/ping_kicker.amxx')))

  // The plugin's defaults: the limit the host has until they choose one, and the seconds the description gives from
  // the first warning to the kick.
  const rules = fs.readFileSync(new URL('../native/plugins/ping_kicker.inc', import.meta.url), 'utf8')
  const define = (name: string) => Number(new RegExp(`^#define ${name} (\\d+)`, 'm').exec(rules)?.[1])
  const limit = plugin.options?.find(setting => setting.id === 'limit')
  assert.ok(limit)
  assert.equal(chosen(limit, undefined)?.cvars?.frag16_maxping, String(define('HP_MAX_PING')))
  assert.match(fs.readFileSync(path.join(amx, 'configs/amxx.cfg'), 'utf8'), /^frag16_maxping 200$/m)
  assert.deepEqual(
    limit.choices.map(choice => choice.cvars),
    [{ frag16_maxping: '150' }, { frag16_maxping: '200' }, { frag16_maxping: '300' }]
  )
  assert.match(plugin.description, new RegExp(`for ${(define('HP_CHECKS') - 1) * define('HP_INTERVAL')} seconds`))
  // It says nothing of packet loss, which has no limit until the host sets one.
  assert.equal(define('HP_MAX_LOSS'), 0)
})

test('isolated plugin lists always include Ultimate Sounds, StatsX, the vote kick and their resources', t => {
  const bundle = fakeBundle(t)
  const first = temp(t)
  const second = temp(t)
  for (const root of [first, second]) fakeGame(root)
  const settings = { enabled: true, plugins: ['welcome'] }
  assert.throws(() => prepare(first, null, settings), /missing/)
  const list = (root: string) =>
    fs.readFileSync(path.join(root, 'cstrike/addons/amxmodx/configs/plugins.ini'), 'utf8').trim()
  assert.deepEqual(prepare(first, bundle, settings), ['-dll', 'addons/metamod/dlls/' + library('metamod')])
  prepare(second, bundle, { ...settings, plugins: ['zombie_plague'] })
  assert.equal(
    list(first),
    'frag16_rules.amxx\nfrag16_blood.amxx\nfrag16_bots.amxx\nfrag16_warmup.amxx\nfrag16_mapchange.amxx\nfrag16_smoke.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx\nwelcome.amxx'
  )
  assert.equal(
    list(second),
    'frag16_rules.amxx\nfrag16_blood.amxx\nfrag16_bots.amxx\nfrag16_mapchange.amxx\nfrag16_smoke.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx'
  )
  const amx = path.join(first, 'cstrike/addons/amxmodx')
  for (const file of [
    'modules/' + moduleFile('csx'),
    'data/lang/statsx.txt',
    'data/csstats.amxx',
    'plugins/statsx.amxx',
    'plugins/votekick.amxx',
    'plugins/nadedrop.amxx',
    'plugins/frag16_admin.amxx',
    'plugins/frag16_bots.amxx',
    'plugins/' + smokePlugin,
    'plugins/' + warmupPlugin,
    'plugins/' + mapChangePlugin,
    'modules/' + moduleFile('hamsandwich'),
    ...gamedata.map(file => 'data/' + file)
  ]) {
    assert.ok(fs.existsSync(path.join(amx, file)), file)
  }
  assert.ok(fs.existsSync(path.join(first, 'cstrike', smokeSprite)))
  // The whole gamedata folder is installed, and a file the bundle no longer has is removed.
  const rules = 'gamedata/common.games/gamerules.games/master.games.txt'
  fs.mkdirSync(path.dirname(path.join(bundle, rules)), { recursive: true })
  fs.writeFileSync(path.join(bundle, rules), 'test')
  fs.writeFileSync(path.join(amx, 'data/gamedata/common.games/stale.txt'), 'old')
  prepare(first, bundle, settings)
  assert.ok(fs.existsSync(path.join(amx, 'data', rules)))
  assert.ok(!fs.existsSync(path.join(amx, 'data/gamedata/common.games/stale.txt')))
  fs.rmSync(path.join(bundle, 'gamedata/common.games/gamerules.games'), { recursive: true })
  assert.equal(
    fs.readFileSync(path.join(amx, 'configs/modules.ini'), 'utf8').trim(),
    'csx\ncstrike\nfakemeta\nhamsandwich'
  )
  assert.match(fs.readFileSync(path.join(amx, 'configs/amxx.cfg'), 'utf8'), /^csstats_rank 0$/m)
  const ranks = path.join(amx, 'data/csstats.dat')
  fs.writeFileSync(ranks, 'existing rankings')
  prepare(first, bundle, { ...settings, plugins: [] })
  assert.equal(fs.readFileSync(ranks, 'utf8'), 'existing rankings')
  for (const file of [
    moduleFile('csx'),
    'csstats.amxx',
    'statsx.txt',
    'statsx.amxx',
    'votekick.amxx',
    'nadedrop.amxx',
    'frag16_admin.amxx',
    'frag16_bots.amxx',
    smokePlugin,
    smokeSprite,
    warmupPlugin,
    moduleFile('hamsandwich'),
    ...gamedata
  ]) {
    fs.unlinkSync(path.join(bundle, file))
    assert.throws(() => prepare(first, bundle, settings), /missing/)
    fs.writeFileSync(path.join(bundle, file), 'test')
  }
  assert.equal(
    list(first),
    'frag16_rules.amxx\nfrag16_blood.amxx\nfrag16_bots.amxx\nfrag16_warmup.amxx\nfrag16_mapchange.amxx\nfrag16_smoke.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx'
  )
  assert.deepEqual(fs.readdirSync(path.join(first, 'cstrike/sound/frag16')).sort(), [...sounds].sort())
  assert.ok(fs.existsSync(path.join(first, 'cstrike/addons/amxmodx/data/lang/ultimate_sounds.txt')))
  fs.unlinkSync(path.join(bundle, 'source/sounds/prepare.wav'))
  assert.throws(() => prepare(first, bundle, settings), /missing/)
  fs.writeFileSync(path.join(bundle, 'source/sounds/prepare.wav'), 'test')
  assert.equal(
    list(second),
    'frag16_rules.amxx\nfrag16_blood.amxx\nfrag16_bots.amxx\nfrag16_mapchange.amxx\nfrag16_smoke.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx'
  )
  const external = temp(t)
  fs.mkdirSync(path.join(external, 'cstrike/addons'), { recursive: true })
  assert.throws(() => prepare(external, bundle, settings), /unmanaged/)
})

test("every AMX Mod X server runs Frag16 Server's blood plugin, with Fakemeta", t => {
  const bundle = fakeBundle(t)
  const root = temp(t)
  fakeGame(root)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  const none = { enabled: true, plugins: [] }
  prepare(root, bundle, none)
  assert.ok(fs.existsSync(path.join(amx, 'plugins', bloodPlugin)))
  assert.ok(fs.existsSync(path.join(amx, 'modules', moduleFile('fakemeta'))))
  assert.deepEqual(fs.readFileSync(path.join(amx, 'configs/plugins.ini'), 'utf8').trim().split('\n').slice(0, 2), [
    rulesPlugin,
    bloodPlugin
  ])
  assert.ok(fs.readFileSync(path.join(amx, 'configs/modules.ini'), 'utf8').split('\n').includes('fakemeta'))
  fs.unlinkSync(path.join(bundle, bloodPlugin))
  assert.throws(() => prepare(root, bundle, none), /missing/)
})

test("every AMX Mod X server runs Frag16 Server's bot marker plugin", t => {
  const bundle = fakeBundle(t)
  const root = temp(t)
  fakeGame(root)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  const none = { enabled: true, plugins: [] }
  prepare(root, bundle, none)
  assert.ok(fs.existsSync(path.join(amx, 'plugins', botsPlugin)))
  assert.deepEqual(fs.readFileSync(path.join(amx, 'configs/plugins.ini'), 'utf8').trim().split('\n').slice(0, 3), [
    rulesPlugin,
    bloodPlugin,
    botsPlugin
  ])
  fs.unlinkSync(path.join(bundle, botsPlugin))
  assert.throws(() => prepare(root, bundle, none), /missing/)
})

test('every AMX Mod X server runs the final-round map-change plugin', t => {
  const bundle = fakeBundle(t)
  const root = temp(t)
  fakeGame(root)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  prepare(root, bundle, { enabled: true, plugins: [] })
  assert.ok(fs.existsSync(path.join(amx, 'plugins', mapChangePlugin)))
  assert.deepEqual(fs.readFileSync(path.join(amx, 'configs/plugins.ini'), 'utf8').trim().split('\n').slice(0, 5), [
    rulesPlugin,
    bloodPlugin,
    botsPlugin,
    warmupPlugin,
    mapChangePlugin
  ])
  fs.unlinkSync(path.join(bundle, mapChangePlugin))
  assert.throws(() => prepare(root, bundle, { enabled: true, plugins: [] }), /missing/)
})

test("every AMX Mod X server runs Frag16 Server's rules plugin, which reads the shield rule from amxx.cfg", t => {
  const bundle = fakeBundle(t)
  const root = temp(t)
  fakeGame(root)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  const config = () => fs.readFileSync(path.join(amx, 'configs/amxx.cfg'), 'utf8').split('\n')
  const none = { enabled: true, plugins: [], options: {} }
  prepare(root, bundle, none)
  assert.ok(config().includes('frag16_shield 0'), 'the shield is off by default')
  assert.ok(config().includes('frag16_bombtimer 1'), 'the bomb countdown is on by default')
  assert.ok(config().includes('frag16_warmup 1'), 'the warmup is on by default')
  assert.ok(config().includes('csstats_rank 0'))
  assert.ok(fs.existsSync(path.join(amx, 'plugins', rulesPlugin)))
  assert.ok(fs.existsSync(path.join(amx, 'modules', moduleFile('cstrike'))))
  prepare(root, bundle, none, { ...defaultRules(), shield: true })
  assert.ok(config().includes('frag16_shield 1'))
  // A save while the server runs rewrites it, so the next map keeps the new rule.
  refreshConfig(root, { ...defaults(), amxx: none, rules: { ...defaultRules(), shield: false } })
  assert.ok(config().includes('frag16_shield 0'))
  refreshConfig(root, { ...defaults(), amxx: none, rules: { ...defaultRules(), warmup: false } })
  assert.ok(config().includes('frag16_warmup 0'))
  fs.unlinkSync(path.join(bundle, rulesPlugin))
  assert.throws(() => prepare(root, bundle, none), /missing/)
})

// The save handler rewrote the running server's config before it saved the settings. When the save failed, the next
// map read the rules the failed save had rejected.
test("a failed save leaves a running server's config as it was", t => {
  const root = temp(t)
  fs.mkdirSync(path.join(root, 'cstrike/addons/amxmodx/configs'), { recursive: true })
  const serverCfg = path.join(root, 'cstrike/server.cfg')
  fs.writeFileSync(serverCfg, 'hostname "Before"\n')
  const next = validate({ ...defaults(), name: 'After' })
  assert.throws(() => saveAndRefresh(path.join(root, 'missing', 'server.json'), root, next, true))
  assert.equal(fs.readFileSync(serverCfg, 'utf8'), 'hostname "Before"\n')
  // A save that succeeds rewrites it, and only while the server runs.
  const file = path.join(root, 'server.json')
  assert.equal(saveAndRefresh(file, root, next, false).name, 'After')
  assert.equal(fs.readFileSync(serverCfg, 'utf8'), 'hostname "Before"\n')
  saveAndRefresh(file, root, next, true)
  assert.match(fs.readFileSync(serverCfg, 'utf8'), /hostname "After"/)
})

test('gamedata is installed only for the game library it was measured for', t => {
  const bundle = fakeBundle(t)
  const root = temp(t)
  const settings = { enabled: true, plugins: [] }
  const installed = () => fs.existsSync(path.join(root, 'cstrike/addons/amxmodx/data/gamedata'))
  assert.equal(gamedataMismatch(root, bundle), false, 'no game library to compare yet')
  fakeGame(root)
  assert.equal(gameRevision(path.join(root, gameLibrary)), REVISION.slice(0, 7))
  prepare(root, bundle, settings)
  assert.equal(installed(), true)
  assert.equal(gamedataMismatch(root, bundle), false)
  // A newer game library from the unpinned FWGS release: the offsets no longer fit, so they are removed.
  fakeGame(root, '1234abc')
  prepare(root, bundle, settings)
  assert.equal(installed(), false)
  assert.equal(gamedataMismatch(root, bundle), true)
  assert.equal(gamedataMismatch(root, null), false, 'no bundle to compare')
  fs.unlinkSync(path.join(root, gameLibrary))
  prepare(root, bundle, settings)
  assert.equal(installed(), false)
  assert.equal(gamedataMismatch(root, bundle), false)
  fakeGame(root)
  fs.unlinkSync(path.join(bundle, 'regamedll.txt'))
  assert.throws(() => prepare(root, bundle, settings), /missing/)
})

// War3FT's own run is in its test below.
test('the warmup plugin runs in Classic, not in the modes that own their rounds', t => {
  const bundle = fakeBundle(t)
  for (const name of ['fun', 'fakemeta', 'hamsandwich']) fs.writeFileSync(path.join(bundle, moduleFile(name)), 'test')
  for (const [plugins, runs] of [
    [[], true],
    [['zombie_plague'], false],
    [['frag16_csdm'], false],
    [['frag16_gungame'], false]
  ] as const) {
    const root = temp(t)
    fakeGame(root)
    prepare(root, bundle, validateAmxx({ enabled: true, plugins: [...plugins] }))
    const amx = path.join(root, 'cstrike/addons/amxmodx')
    const list = fs.readFileSync(path.join(amx, 'configs/plugins.ini'), 'utf8').split('\n')
    assert.equal(list.includes(warmupPlugin), runs, plugins.join() || 'classic')
    assert.equal(fs.existsSync(path.join(amx, 'plugins', warmupPlugin)), runs, plugins.join() || 'classic')
  }
})

test('War3FT is an optional game mode that installs its modules and excludes Zombie Plague', t => {
  const bundle = fakeBundle(t)
  fs.unlinkSync(path.join(bundle, 'war3ft.amxx'))
  // A bundle built without War3FT still runs every other plugin.
  assert.equal(available(bundle), true)
  assert.equal(available(bundle, ['zombie_plague']), true)
  assert.equal(available(bundle, ['war3ft']), false)
  const root = temp(t)
  fs.mkdirSync(path.join(root, 'cstrike'))
  const settings = { enabled: true, plugins: ['war3ft'] }
  assert.throws(() => prepare(root, bundle, settings), /Warcraft 3 Frozen Throne is not in this build/)
  const war3 = [
    'war3ft.amxx',
    'war3FT.txt',
    'wc3.css',
    moduleFile('engine'),
    moduleFile('fun'),
    moduleFile('sqlite'),
    'war3ft/war3FT.cfg',
    'war3ft/disable/item_gloves.cfg',
    'war3ft/disable/skill_orc_nade.cfg'
  ]
  for (const file of war3) {
    fs.mkdirSync(path.join(bundle, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(bundle, file), 'test')
  }
  fs.writeFileSync(path.join(bundle, 'war3ft/war3FT.cfg'), 'wc3_show_kill_obj\t0\nwc3_xp_radius\t750\n')
  assert.equal(available(bundle, ['war3ft']), true)
  // Either XP choice can be picked while the server is stopped, so War3FT needs the module its saved XP uses too.
  fs.renameSync(path.join(bundle, moduleFile('sqlite')), path.join(bundle, 'sqlite.off'))
  assert.equal(available(bundle, ['war3ft']), false)
  fs.renameSync(path.join(bundle, 'sqlite.off'), path.join(bundle, moduleFile('sqlite')))
  prepare(root, bundle, settings)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  const read = (file: string) => fs.readFileSync(path.join(amx, file), 'utf8').trim()
  assert.equal(read('configs/modules.ini'), 'csx\ncstrike\nfakemeta\nhamsandwich\nengine\nfun')
  assert.equal(
    read('configs/plugins.ini'),
    'frag16_rules.amxx\nfrag16_blood.amxx\nfrag16_bots.amxx\nfrag16_warmup.amxx\nfrag16_mapchange.amxx\nfrag16_smoke.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx\nwar3ft.amxx'
  )
  // War3FT resets its levels when the warmup restarts the round, so the plugin runs and is required beside it.
  assert.ok(fs.existsSync(path.join(amx, 'plugins', warmupPlugin)))
  fs.renameSync(path.join(bundle, warmupPlugin), path.join(bundle, 'warmup.off'))
  assert.equal(available(bundle, ['war3ft']), false)
  fs.renameSync(path.join(bundle, 'warmup.off'), path.join(bundle, warmupPlugin))
  for (const file of [
    'modules/' + moduleFile('engine'),
    'modules/' + moduleFile('fun'),
    'data/lang/war3FT.txt',
    'plugins/war3ft.amxx',
    'configs/war3ft/war3FT.cfg',
    'configs/war3ft/disable/item_gloves.cfg',
    'configs/war3ft/disable/skill_orc_nade.cfg'
  ]) {
    assert.ok(fs.existsSync(path.join(amx, file)), file)
  }
  assert.ok(fs.existsSync(path.join(root, 'cstrike/wc3.css')))
  assert.equal(read('configs/war3ft/war3FT.cfg'), 'wc3_show_kill_obj\t1', 'its config goes in as Frag16 Server sets it')
  assert.ok(!fs.existsSync(path.join(amx, 'modules', moduleFile('sqlite'))), 'Quick XP saves nothing')
  // Switching to another mode leaves no War3FT modules behind in the module list.
  prepare(root, bundle, { enabled: true, plugins: ['zombie_plague'] })
  assert.equal(read('configs/modules.ini'), 'csx\ncstrike\nfakemeta\nhamsandwich\nfun')
  assert.throws(() => validateAmxx({ enabled: true, plugins: ['zombie_plague', 'war3ft'] }), /one gameplay mode/)
})

// War3FT's own tables give each XP mode its climb: the kills of players of one's own level that take a player up each
// level. The Plugins tab draws these on the XP choices' cards.
test("War3FT's XP tables come to the kills each level takes in either mode", () => {
  assert.deepEqual(climb(quickXp), [15, 25, 37, 49, 61, 73, 85, 94, 108, 119])
  assert.deepEqual(climb(savedXp), [17, 30, 50, 83, 140, 240, 418, 738, 1272, 2186])
  assert.equal(killXp(quickXp), '10–95 XP a kill')
  assert.equal(killXp(savedXp), '6–32 XP a kill')
  // A kill that earns more than a level needs carries the rest over, and can reach two levels at once.
  assert.deepEqual(climb({ needs: [0, 10, 20], gives: [15, 5] }), [1, 2])
  assert.deepEqual(climb({ needs: [0, 10, 12], gives: [15, 5] }), [1, 1])
  assert.throws(() => climb({ needs: [0, 10, 20], gives: [5] }), /no XP for a kill at level 1/)
  const war3 = catalog.find(p => p.id === 'war3ft')?.options?.find(o => o.id === 'xp')
  assert.deepEqual(
    war3?.choices.map(({ id, tag, climbs }) => [id, tag, climbs?.['normal 0']?.at(-1)]),
    [
      ['quick', '10–95 XP a kill', 119],
      ['saved', '6–32 XP a kill', 2186]
    ]
  )
})

// The XP rate scales each level's XP as War3FT's wc3_xp_multiplier does, rounded; the start level gives a race that
// level's XP, so its levels up to there take no kills.
test("War3FT's climbs follow the XP rate and the start level", () => {
  const table = { needs: [0, 10, 20, 40], gives: [5, 5, 5] }
  assert.deepEqual(climb(table), [2, 4, 8])
  assert.deepEqual(climb(table, { multiplier: 0.5 }), [1, 2, 4])
  assert.deepEqual(climb(table, { multiplier: 0.25 }), [1, 1, 2], 'levels of 3 XP (2.5 rounded), 5 and 10')
  assert.deepEqual(climb(table, { start: 2 }), [0, 0, 4])
  assert.deepEqual(climb(table, { multiplier: 0.5, start: 1 }), [0, 1, 3])
  // Double XP climbs every level in about half the kills.
  assert.deepEqual(climb(quickXp, { multiplier: 0.5 }), [8, 13, 19, 25, 31, 37, 43, 48, 55, 60])
  assert.deepEqual(climb(savedXp, { start: 5 }).slice(0, 6), [0, 0, 0, 0, 0, 100])
  // Every rate and start level the host can choose, for the cards to draw.
  assert.deepEqual(Object.keys(climbs(quickXp)), [
    'normal 0',
    'normal 3',
    'normal 5',
    'double 0',
    'double 3',
    'double 5'
  ])
  assert.deepEqual(climbs(savedXp)['double 3'], climb(savedXp, { multiplier: 0.5, start: 3 }))
})

// War3FT's XP is quick and lasts a map unless the host chooses saved XP, which War3FT keeps in SQLite between maps and
// restarts. Its config gets wc3_save_xp from the choice, and the SQLite module loads with it.
test("War3FT's XP is quick until the host chooses saved XP, which loads the SQLite module", t => {
  assert.deepEqual(defaults().amxx.options.war3ft, { xp: 'quick', rate: 'normal', start: '0' })
  const war3 = catalog.find(p => p.id === 'war3ft')?.options?.find(o => o.id === 'xp')
  assert.deepEqual(
    war3?.choices.map(choice => [choice.id, choice.modules ?? []]),
    [
      ['quick', []],
      ['saved', ['sqlite']]
    ]
  )
  const war3ft = (value: unknown) => validateAmxx({ enabled: true, plugins: ['war3ft'], options: value }).options.war3ft
  const quick = { xp: 'quick', rate: 'normal', start: '0' }
  assert.deepEqual(war3ft({ war3ft: { xp: 'saved', rate: 'double', start: '5' } }), {
    xp: 'saved',
    rate: 'double',
    start: '5'
  })
  // Settings from older or newer versions: missing ones get their default, unknown ones are dropped.
  assert.deepEqual(war3ft({ war3ft: { xp: 'saved' } }), { ...quick, xp: 'saved' })
  assert.deepEqual(war3ft(undefined), quick)
  assert.deepEqual(war3ft({ war3ft: { xp: 'slow', start: 4, rate: 'triple' } }), quick)
  assert.deepEqual(validateAmxx({ enabled: true, plugins: [], options: { other: { a: 'b' } } }).options, defaultOptions)
  assert.deepEqual(war3ft({ war3ft: { xp: 'saved', pace: 2 } }), { ...quick, xp: 'saved' })
  assert.deepEqual(war3ft({ war3ft: 'saved' }), quick)
  for (const bad of [null, 'saved', ['saved']]) assert.throws(() => war3ft(bad), /Invalid AMX Mod X settings/)
  // The choice stays while War3FT is off, for when it's on again.
  const off = validateAmxx({ enabled: true, plugins: [], options: { war3ft: { xp: 'saved' } } })
  assert.deepEqual(off.options.war3ft, { ...quick, xp: 'saved' })

  const bundle = fakeBundle(t)
  for (const file of [moduleFile('engine'), moduleFile('fun'), moduleFile('sqlite'), 'war3FT.txt', 'wc3.css']) {
    fs.writeFileSync(path.join(bundle, file), 'test')
  }
  fs.mkdirSync(path.join(bundle, 'war3ft/disable'), { recursive: true })
  for (const file of ['disable/item_gloves.cfg', 'disable/skill_orc_nade.cfg']) {
    fs.writeFileSync(path.join(bundle, 'war3ft', file), 'test')
  }
  const shipped = [
    'wc3_save_xp\t\t0\t\t// Enables saving of experience',
    'wc3_xp_multiplier\t1.0\t\t// set the level required to gain a level as a multiple (default 1.0)',
    'wc3_start_level\t\t0\t\t// What level should all players start at when joining? (default is 0)'
  ]
  fs.writeFileSync(path.join(bundle, 'war3ft/war3FT.cfg'), shipped.join('\n') + '\n')
  const root = temp(t)
  fakeGame(root)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  const read = (file: string) => fs.readFileSync(path.join(amx, file), 'utf8').trim()
  prepare(root, bundle, { enabled: true, plugins: ['war3ft'], options: { war3ft: { xp: 'saved' } } })
  assert.equal(read('configs/war3ft/war3FT.cfg'), shipped.join('\n').replace('save_xp\t\t0', 'save_xp\t\t1'))
  assert.equal(read('configs/modules.ini'), 'csx\ncstrike\nfakemeta\nhamsandwich\nengine\nfun\nsqlite')
  assert.ok(fs.existsSync(path.join(amx, 'modules', moduleFile('sqlite'))))
  // War3FT runs its own config after amxx.cfg, so the XP rate and start level are in both.
  prepare(root, bundle, {
    enabled: true,
    plugins: ['war3ft'],
    options: { war3ft: { xp: 'quick', rate: 'double', start: '3' } }
  })
  assert.deepEqual(read('configs/war3ft/war3FT.cfg').split('\n'), [
    shipped[0],
    'wc3_xp_multiplier\t0.5\t\t// set the level required to gain a level as a multiple (default 1.0)',
    'wc3_start_level\t\t3\t\t// What level should all players start at when joining? (default is 0)'
  ])
  assert.match(read('configs/amxx.cfg'), /^wc3_save_xp 0\nwc3_xp_multiplier 0\.5\nwc3_start_level 3$/m)
  assert.equal(read('configs/modules.ini'), 'csx\ncstrike\nfakemeta\nhamsandwich\nengine\nfun')
  // Another mode with saved XP chosen for War3FT loads no SQLite.
  prepare(root, bundle, { enabled: true, plugins: ['frag16_csdm'], options: { war3ft: { xp: 'saved' } } })
  assert.equal(read('configs/modules.ini'), 'csx\ncstrike\nfakemeta\nfun\nhamsandwich')
})

test("a plugin's settings read the host's choice, else the default, and change one at a time", () => {
  const war3 = catalog.find(p => p.id === 'war3ft')
  assert.ok(war3?.options)
  const [xp] = war3.options
  assert.ok(xp)
  assert.equal(chosen(xp, 'saved')?.id, 'saved')
  assert.equal(chosen(xp, 'slow')?.id, 'quick')
  assert.equal(chosen(xp, undefined)?.id, 'quick')
  assert.equal(chosen({ ...xp, choices: [] }, 'saved'), undefined)
  assert.deepEqual(
    pluginSettings(war3, { war3ft: { xp: 'saved' } }).map(({ setting, choice }) => [setting.id, choice.id]),
    [
      ['xp', 'saved'],
      ['rate', 'normal'],
      ['start', '0']
    ]
  )
  assert.deepEqual(
    pluginSettings(war3, {}).map(({ choice }) => choice.id),
    ['quick', 'normal', '0']
  )
  // A setting's default needn't be its first choice.
  const limit = catalog.find(p => p.id === 'ping_kicker')?.options?.find(o => o.id === 'limit')
  assert.ok(limit)
  assert.deepEqual(
    [chosen(limit, undefined)?.id, chosen(limit, '300')?.id, chosen(limit, 'x')?.id],
    ['200', '300', '200']
  )
  // The XP cards' climbs follow the rate and start level chosen; settings without climbs have none.
  assert.equal(climbKey(war3, xp, {}), 'normal 0')
  assert.equal(climbKey(war3, xp, { war3ft: { rate: 'double', start: '5' } }), 'double 5')
  assert.deepEqual(
    choiceClimbs(xp, 'double 5')?.map(climb => climb.at(-1)),
    [climbs(quickXp)['double 5']?.at(-1), climbs(savedXp)['double 5']?.at(-1)]
  )
  assert.equal(choiceClimbs(xp, 'triple 0'), null)
  const [, rate] = war3.options
  assert.ok(rate)
  assert.equal(climbKey(war3, rate, {}), '')
  assert.equal(choiceClimbs(rate, ''), null)
  // The console variables the choices set.
  assert.deepEqual(choiceCvars(war3, { war3ft: { xp: 'saved', start: '5' } }), {
    wc3_save_xp: '1',
    wc3_xp_multiplier: '1.0',
    wc3_start_level: '5'
  })
  assert.equal(pluginSettings(catalog.find(p => p.id === 'welcome') ?? war3, {}).length, 0)
  const before = { war3ft: { xp: 'quick', other: 'kept' }, ping_kicker: { limit: '200' } }
  assert.deepEqual(withOption(before, 'war3ft', 'xp', 'saved'), {
    war3ft: { xp: 'saved', other: 'kept' },
    ping_kicker: { limit: '200' }
  })
  assert.deepEqual(withOption({}, 'war3ft', 'xp', 'saved'), { war3ft: { xp: 'saved' } })
  assert.deepEqual(before.war3ft, { xp: 'quick', other: 'kept' }, 'the settings it was given stay as they were')
})

test('CSDM and GunGame are game modes of our own that load the modules they use, one mode at a time', t => {
  const bundle = fakeBundle(t)
  const root = temp(t)
  fakeGame(root)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  const read = (file: string) => fs.readFileSync(path.join(amx, file), 'utf8').trim()
  const required =
    'frag16_rules.amxx\nfrag16_blood.amxx\nfrag16_bots.amxx\nfrag16_mapchange.amxx\nfrag16_smoke.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx'
  for (const id of ['frag16_csdm', 'frag16_gungame']) {
    for (const name of ['fun', 'fakemeta', 'hamsandwich']) {
      const file = path.join(bundle, moduleFile(name))
      if (!fs.existsSync(file)) fs.writeFileSync(file, 'test')
    }
    assert.equal(available(bundle, [id]), true)
    // Profiles created before CSDM excluded grenade drops still name the plugin explicitly.
    const profile = validateAmxx({ enabled: true, plugins: ['nadedrop', id] })
    const csdm = id === 'frag16_csdm'
    assert.equal(profile.plugins.includes('nadedrop'), !csdm)
    const classic = validateAmxx({ ...profile, plugins: profile.plugins.filter(p => p !== id) })
    assert.ok(classic.plugins.includes('nadedrop'))
    prepare(root, bundle, profile)
    const locked = csdm ? required.replace('nadedrop.amxx\n', '') : required
    assert.equal(read('configs/plugins.ini'), `${locked}\n${id}.amxx`)
    assert.equal(
      read('configs/modules.ini'),
      csdm ? 'csx\ncstrike\nfakemeta\nfun\nhamsandwich' : 'csx\ncstrike\nfakemeta\nhamsandwich\nfun'
    )
    assert.ok(fs.existsSync(path.join(amx, 'modules', moduleFile('fun'))))
  }
  for (const pair of [
    ['frag16_csdm', 'frag16_gungame'],
    ['frag16_gungame', 'war3ft'],
    ['zombie_plague', 'frag16_csdm']
  ]) {
    assert.throws(() => validateAmxx({ enabled: true, plugins: pair }), /one gameplay mode/)
  }
})

// CSDM and GunGame are free for all unless the host chooses teams, and GunGame's guns take two kills unless the host
// chooses one or three. amxx.cfg sets them once the plugins have registered their settings, on every map.
test("CSDM's and GunGame's settings go to amxx.cfg, for the mode that's on", t => {
  const bundle = fakeBundle(t)
  for (const name of ['fun', 'fakemeta', 'hamsandwich']) fs.writeFileSync(path.join(bundle, moduleFile(name)), 'test')
  const root = temp(t)
  fakeGame(root)
  const config = () =>
    fs.readFileSync(path.join(root, 'cstrike/addons/amxmodx/configs/amxx.cfg'), 'utf8').split('\n').slice(5, -1)
  prepare(root, bundle, validateAmxx({ enabled: true, plugins: ['frag16_csdm'] }))
  assert.deepEqual(config(), ['mp_freeforall 1'])
  prepare(
    root,
    bundle,
    validateAmxx({ enabled: true, plugins: ['frag16_csdm'], options: { frag16_csdm: { mode: 'teams' } } })
  )
  assert.deepEqual(config(), ['mp_freeforall 0'])
  const gungame = { frag16_gungame: { mode: 'teams', kills: '3' }, frag16_csdm: { mode: 'ffa' } }
  prepare(root, bundle, validateAmxx({ enabled: true, plugins: ['frag16_gungame'], options: gungame }))
  assert.deepEqual(config(), ['mp_freeforall 0', 'frag16_gg_kills 3'])
  // Without AMX Mod X, nothing.
  assert.deepEqual(optionCvars({ enabled: false, plugins: ['frag16_gungame'], options: gungame }), [])
  // A save while the server runs rewrites them with the rest, for the next map.
  refreshConfig(root, {
    ...defaults(),
    amxx: validateAmxx({ enabled: true, plugins: ['frag16_gungame'], options: { frag16_gungame: { kills: '1' } } })
  })
  assert.deepEqual(config(), ['mp_freeforall 1', 'frag16_gg_kills 1'])

  // The tags count the kills a race takes: each gun's, then one for the grenade and one for the knife.
  const kills = catalog.find(p => p.id === 'frag16_gungame')?.options?.find(o => o.id === 'kills')
  assert.deepEqual(
    kills?.choices.map(({ id, tag }) => [id, tag]),
    [
      ['1', '23 kills to win'],
      ['2', '44 kills to win'],
      ['3', '65 kills to win']
    ]
  )
})

// GunGame's plugin and its settings agree: the ladder's guns, and the setting it reads the kills from.
test("GunGame's settings match its plugin", () => {
  const read = (file: string) => fs.readFileSync(new URL(`../native/plugins/${file}`, import.meta.url), 'utf8')
  const ladder = /GG_LADDER\[\]\[\] = \{([^}]*)\}/.exec(read('gungame.inc'))?.[1] ?? ''
  const weapons = [...ladder.matchAll(/"weapon_(\w+)"/g)].map(match => match[1])
  assert.deepEqual(weapons.slice(-2), ['hegrenade', 'knife'])
  assert.equal(weapons.length, gunLevels + 2)
  assert.match(read('gungame.inc'), /^#define GG_GUN_KILLS 2$/m)
  assert.match(read('frag16_gungame.sma'), /create_cvar\("frag16_gg_kills", "2",.*true, 1\.0, true, 3\.0\)/)
})

// Every console variable a plugin's choice sets is one that plugin, the game library or War3FT has: one of Frag16
// Server's own plugins creates each frag16_ one, with the range the choices fit in.
test('plugin choices set only variables their plugins create', () => {
  const sources = fs
    .readdirSync(new URL('../native/plugins/', import.meta.url))
    .filter(file => file.endsWith('.sma'))
    .map(file => fs.readFileSync(new URL(`../native/plugins/${file}`, import.meta.url), 'utf8'))
    .join('\n')
  const cvars = catalog.flatMap(plugin =>
    (plugin.options ?? []).flatMap(setting => setting.choices.flatMap(choice => Object.entries(choice.cvars ?? {})))
  )
  assert.ok(cvars.length > 0)
  for (const [name, value] of cvars) {
    assert.match(name, /^(frag16_|mp_|wc3_)\w+$/)
    if (!name.startsWith('frag16_')) continue
    const created = new RegExp(`create_cvar\\("${name}",[^\\n]*, true, ([\\d.]+), true, ([\\d.]+)\\)`).exec(sources)
    assert.ok(created, `${name} is created by a plugin`)
    assert.ok(
      Number(value) >= Number(created[1]) && Number(value) <= Number(created[2]),
      `${name} ${value} is in range`
    )
  }
})

// War3FT's config keeps the XP each kill earns quiet (wc3_show_kill_obj 0), so players never saw it, and the web
// client's XP pop-up had nothing to show for kills. It shows the name, race and health of the player under the
// crosshair in the middle of the screen (wc3_show_player 1), which players don't want. It also sets two settings War3FT
// doesn't register, which the server warned about at every start. These are its lines as the pinned revision ships them.
test("War3FT's config tells players the XP kills earn, shows nothing on aim and sets only settings War3FT has", () => {
  const shipped = [
    '// Experience Options',
    '',
    'wc3_xp_multiplier\t1.0\t\t// set the level required to gain a level as a multiple (default 1.0)',
    'wc3_xp_weap_multiplier\t1\t\t// Award XP based on the weapon used (default is 1)',
    'wc3_min_players\t\t2\t\t// Minimum amount of players needed b4 awarding XP (default is 2)',
    'wc3_show_objectives\t1\t\t// If enabled, will display message in chat to show XP they gain (default is 1)',
    'wc3_show_kill_obj\t0\t\t// Shows how much XP you gain for killing someone (each kill, default is 0)',
    'wc3_xp_radius\t\t750\t\t// Radius to give XP to teammates near where the special objective is completed',
    '',
    '// HUD Options',
    'wc3_show_player\t\t1\t\t// Show teammate and enemy information in the center of the screen when they are on target? (not for DOD, default is 1)',
    ''
  ]
  assert.deepEqual(war3Config(shipped.join('\r\n')).split('\r\n'), [
    ...shipped.slice(0, 3),
    shipped[4],
    shipped[5],
    'wc3_show_kill_obj\t1\t\t// Shows how much XP you gain for killing someone (each kill, default is 0)',
    '',
    '// HUD Options',
    'wc3_show_player\t\t0\t\t// Show teammate and enemy information in the center of the screen when they are on target? (not for DOD, default is 1)',
    ''
  ])
  assert.equal(war3Config('wc3_show_kill_obj "0"\n'), 'wc3_show_kill_obj 1\n')
  assert.equal(war3Config('wc3_show_player "1"\n', { wc3_show_player: '1' }), 'wc3_show_player 0\n')
  // The host's choices replace the shipped values, whatever they are, and only those of the settings they name.
  assert.equal(war3Config('wc3_save_xp\t0\t// on\n', { wc3_save_xp: '1' }), 'wc3_save_xp\t1\t// on\n')
  assert.equal(war3Config('wc3_save_xp "1"\n', { wc3_save_xp: '0' }), 'wc3_save_xp 0\n')
  assert.equal(war3Config('wc3_save_xp_db\t0\n', { wc3_save_xp: '1' }), 'wc3_save_xp_db\t0\n')
  assert.equal(
    war3Config('  wc3_xp_multiplier 1.0 // rate\r\n', { wc3_xp_multiplier: '0.5' }),
    '  wc3_xp_multiplier 0.5 // rate\r\n'
  )
  assert.equal(war3Config('// wc3_start_level 0', { wc3_start_level: '5' }), '// wc3_start_level 0')
  // Comments that name the settings stay.
  assert.equal(
    war3Config('// wc3_xp_radius 750\n// wc3_show_kill_obj 0'),
    '// wc3_xp_radius 750\n// wc3_show_kill_obj 0'
  )
})

test('Zombie Plague installs its own plugin list, modules, configs and media', t => {
  const bundle = fakeBundle(t)
  const root = temp(t)
  fakeGame(root)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  const read = (file: string) => fs.readFileSync(path.join(amx, file), 'utf8').trim()
  prepare(root, bundle, { enabled: true, plugins: ['zombie_plague'] })
  // AMX Mod X loads the release's own list after plugins.ini.
  assert.equal(
    read('configs/plugins.ini'),
    'frag16_rules.amxx\nfrag16_blood.amxx\nfrag16_bots.amxx\nfrag16_mapchange.amxx\nfrag16_smoke.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx'
  )
  assert.equal(fs.readFileSync(path.join(amx, 'configs/plugins-zombie_plague.ini'), 'utf8'), ZOMBIE_LIST)
  assert.equal(read('configs/modules.ini'), 'csx\ncstrike\nfakemeta\nhamsandwich\nfun')
  for (const file of [
    'plugins/zp50_core.amxx',
    'plugins/zp50_class_zombie.amxx',
    'configs/zombieplague.cfg',
    'configs/zombieplague.ini',
    'data/lang/zombie_plague.txt',
    'data/lang/zombie_plague50.txt',
    ...zombie.modules.map(name => 'modules/' + moduleFile(name))
  ]) {
    assert.ok(fs.existsSync(path.join(amx, file)), file)
  }
  assert.ok(fs.existsSync(path.join(root, 'cstrike/models/player/zombie_source/zombie_source.mdl')))
  // Turning it off removes its list, so none of its plugins load.
  prepare(root, bundle, { enabled: true, plugins: [] })
  assert.ok(!fs.existsSync(path.join(amx, 'configs/plugins-zombie_plague.ini')))
  assert.equal(read('configs/modules.ini'), 'csx\ncstrike\nfakemeta\nhamsandwich')
  // A bundle missing a plugin the list enables cannot run it. One the list turns off is not needed.
  assert.ok(!zombie.required(bundle).some(file => file.includes('zp50_rewards_money')))
  fs.unlinkSync(path.join(bundle, zombie.folder, 'amxmodx/plugins/zp50_class_zombie.amxx'))
  assert.equal(available(bundle), true)
  assert.equal(available(bundle, ['zombie_plague']), false)
  assert.throws(
    () => prepare(root, bundle, { enabled: true, plugins: ['zombie_plague'] }),
    /Zombie Plague 5.0.8 is not in this build/
  )
})

test('plugin lists name the first word of each line that is not a comment', () => {
  assert.deepEqual(zombie.listed(ZOMBIE_LIST), ['zp50_core.amxx', 'zp50_class_zombie.amxx'])
  assert.deepEqual(zombie.listed('  a.amxx  ; note\n;b.amxx\n\n'), ['a.amxx'])
  // Leaving plugins out drops the lines that load them, and keeps the rest as it was.
  assert.equal(zombie.without('a.amxx\r\n; b.amxx\r\nb.amxx debug\r\n\r\n', ['b.amxx']), 'a.amxx\r\n; b.amxx\r\n\r\n')
  assert.equal(zombie.without(ZOMBIE_LIST, []), ZOMBIE_LIST)
})

// Zombie Plague's rounds are its game mode plugins. Infection only leaves the other six out of its list, so ZP never
// picks them; its own config still names them.
test('Zombie Plague runs all its rounds, or infection only when the host chooses it', t => {
  const bundle = fakeBundle(t)
  const modes = ['infection', 'multi', 'swarm', 'nemesis', 'survivor', 'plague', 'armageddon'].map(
    mode => `zp50_gamemode_${mode}.amxx`
  )
  const list = ZOMBIE_LIST + '; Game modes\r\n' + modes.join('\r\n') + '\r\n'
  fs.writeFileSync(path.join(bundle, zombie.folder, zombie.list), list)
  for (const file of modes) fs.writeFileSync(path.join(bundle, zombie.folder, 'amxmodx/plugins', file), 'test')
  const setting = catalog.find(p => p.id === 'zombie_plague')?.options?.find(o => o.id === 'modes')
  assert.deepEqual(setting?.choices.find(choice => choice.id === 'infection')?.without, modes.slice(1))
  const root = temp(t)
  fakeGame(root)
  const installed = () =>
    fs.readFileSync(path.join(root, 'cstrike/addons/amxmodx/configs/plugins-zombie_plague.ini'), 'utf8')
  prepare(root, bundle, validateAmxx({ enabled: true, plugins: ['zombie_plague'] }))
  assert.equal(installed(), list)
  prepare(
    root,
    bundle,
    validateAmxx({ enabled: true, plugins: ['zombie_plague'], options: { zombie_plague: { modes: 'infection' } } })
  )
  assert.equal(installed(), ZOMBIE_LIST + '; Game modes\r\nzp50_gamemode_infection.amxx\r\n')
  // Every round again on the next start: the list is copied afresh.
  prepare(root, bundle, validateAmxx({ enabled: true, plugins: ['zombie_plague'] }))
  assert.equal(installed(), list)
})

test('plugin diagnostics are read-only and available only for AMX servers', () => {
  const server = new Server(() => {
    throw Error('Not launched in this test.')
  })
  const sent: string[] = []
  const child = { stdin: { write: (cmd: string) => sent.push(cmd) } } as unknown as ChildProcessWithoutNullStreams
  const run = { settings: defaults(), notes: notes(), child, link: stdioLink(child) }
  server.run = run
  server.update('Online')
  run.settings.amxx.enabled = false
  assert.throws(() => server.command('amxx plugins'))
  run.settings.amxx.enabled = true
  server.command('amxx plugins')
  assert.throws(() => server.command('amxx plugins\nquit'))
  assert.throws(() => server.command('meta load anything'))
  assert.deepEqual(sent, ['amxx plugins\n'])
})

test('the download address reaches an online server once, and one that would break the command never does', () => {
  const server = new Server(() => {
    throw Error('Not launched in this test.')
  })
  const sent: string[] = []
  const child = { stdin: { write: (cmd: string) => sent.push(cmd) } } as unknown as ChildProcessWithoutNullStreams
  server.downloadFrom('http://203.0.113.7:27015/')
  server.run = { settings: defaults(), notes: notes(), child, link: stdioLink(child) }
  server.downloadFrom('http://203.0.113.7:27015/')
  assert.deepEqual(sent, [], 'not before the server is online')

  server.update('Online')
  server.downloadFrom('http://203.0.113.7:27015/')
  server.downloadFrom('http://203.0.113.7:27015/')
  server.downloadFrom('http://x/"; rcon_password "x"; "/')
  server.downloadFrom('')
  assert.deepEqual(sent, ['sv_downloadurl "http://203.0.113.7:27015/"\n', 'sv_downloadurl ""\n'])
  assert.match(server.logs.at(-1)?.message ?? '', /Ignoring the download address/)
})

test('War3FT lists every stock sound its patch uses, so browser players get them with the map', () => {
  const patch = fs.readFileSync(path.join(import.meta.dirname, '../native/war3ft.patch'), 'utf8')
  const used = Array.from(
    patch.matchAll(/copy\(g_szSounds\[\w+\], 63, "([^"]+\.wav)"\)/g),
    match => `sound/${match[1]}`
  )
  assert.ok(used.length >= 10)
  const war3 = catalog.find(p => p.id === 'war3ft')
  assert.deepEqual(
    used.filter(file => !war3?.precache?.includes(file)),
    []
  )
  for (const file of war3?.precache ?? []) assert.match(file, /^[a-z0-9_]+(\/[a-z0-9_]+)*\.[a-z0-9]+$/)
})

const BUNDLE = path.join(import.meta.dirname, '../build', bundleName)

test(
  'Zombie Plague lists its whole media pack, so browser players get it with the map',
  { skip: fs.existsSync(path.join(BUNDLE, zombie.folder)) ? false : 'needs npm run build:amxx' },
  () => {
    const media = path.join(BUNDLE, zombie.folder, 'cstrike')
    const files = fs
      .readdirSync(media, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => path.relative(media, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    assert.equal(files.length, 46)
    const zp = catalog.find(p => p.id === 'zombie_plague')
    assert.deepEqual(
      files.filter(file => !zp?.precache?.includes(file)),
      []
    )
    for (const file of zp?.precache ?? []) assert.match(file, /^[a-z0-9_]+(\/[a-z0-9_-]+)*\.[a-z0-9]+$/)
  }
)

test('Zombie Plague lists the stock files its code precaches, not only those its configs name', () => {
  // Missing from the list, the browser's engine fetches them through its own downloader, a minute each.
  const zp = catalog.find(p => p.id === 'zombie_plague')
  // zp50_class_zombie's default model, and the hidden hostage of zp50_objective_remover (its model, its textures and
  // the smoke sprite the game library precaches with it).
  for (const file of [
    'models/player/zombie/zombie.mdl',
    'models/scientist.mdl',
    'models/scientistt.mdl',
    'sprites/smoke.spr'
  ]) {
    assert.ok(zp?.precache?.includes(file), file)
  }
})

test('the sound catalog matches Pawn precaches and every clip is a PCM WAV', () => {
  const source = fs.readFileSync(path.join(import.meta.dirname, '../native/plugins/ultimate_sounds.sma'), 'utf8')
  const clips = Array.from(source.matchAll(/precache_sound\("frag16\/([a-z0-9]+\.wav)"\)/g), match => match[1])
  assert.deepEqual(clips.sort(), [...sounds].sort())
  for (const name of sounds) {
    const wav = fs.readFileSync(path.join(import.meta.dirname, '../native/sounds', name))
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
    assert.equal(wav.readUInt16LE(20), 1)
    assert.equal(wav.readUInt16LE(22), 1)
    assert.ok(wav.length > 1024)
  }
})

test('a listed server listens on every interface, and profiles from before listing are unlisted', () => {
  const { listed, ...old } = defaults()
  assert.equal(listed, false)
  assert.equal(validate(old).listed, false)
  assert.equal(validate({ ...old, lan: true, listed: true }).listed, true)
  assert.throws(() => validate({ ...old, lan: false, listed: true }), /network/)
  assert.throws(() => validate({ ...old, lan: true, listed: 'yes' }), /network/)
})

test('the advertisement is off until chosen, and then installs its sprite by hash and the spots of the maps', t => {
  const plugin = catalog.find(p => p.id === 'frag16_advert')
  assert.ok(plugin)
  assert.equal(plugin.name, 'Advertisement')
  assert.equal(plugin.required ?? false, false)
  assert.equal(plugin.tier, undefined)
  assert.equal(defaults().amxx.plugins.includes('frag16_advert'), false)

  const bundle = fakeBundle(t)
  const sprites = (root: string) => fs.readdirSync(path.join(root, 'cstrike/sprites'))
  const config = (root: string) => path.join(root, 'cstrike/addons/amxmodx/configs', advertConfig)

  // Off: no sprite, no file, and the plugin isn't in the list.
  const root = temp(t)
  fakeGame(root)
  prepare(root, bundle, { enabled: true, plugins: [] })
  assert.deepEqual(sprites(root), ['frag16_smoke.spr'])
  assert.ok(!fs.existsSync(config(root)))
  assert.doesNotMatch(
    fs.readFileSync(path.join(root, 'cstrike/addons/amxmodx/configs/plugins.ini'), 'utf8'),
    /frag16_advert/
  )

  // On: the sprite under the hash of its bytes, and the spots of the server's maps only.
  prepare(root, bundle, { enabled: true, plugins: ['frag16_advert'] }, defaultRules(), ['de_dust2', 'de_nuke'])
  const name = spriteName(fs.readFileSync(path.join(bundle, advertSprite)))
  assert.match(name, /^frag16_ad_[0-9a-f]{8}\.spr$/)
  assert.deepEqual(sprites(root).sort(), [name, 'frag16_smoke.spr'])
  assert.deepEqual(
    fs.readFileSync(path.join(root, 'cstrike/sprites', name)),
    fs.readFileSync(path.join(bundle, advertSprite))
  )
  assert.equal(
    fs.readFileSync(config(root), 'utf8'),
    `; Written by Frag16 Server.\nsprite sprites/${name}\nsize 8 4\n[de_dust2]\n-1024 512 128.5 0 90 0 256 128\n100 0 0 0 180 0 128 128\n`
  )
  assert.match(
    fs.readFileSync(path.join(root, 'cstrike/addons/amxmodx/configs/plugins.ini'), 'utf8'),
    /frag16_advert\.amxx/
  )
  assert.ok(fs.existsSync(path.join(root, 'cstrike/addons/amxmodx/plugins/frag16_advert.amxx')))

  // With no maps given every map the bundle has spots for is written.
  prepare(root, bundle, { enabled: true, plugins: ['frag16_advert'] })
  assert.match(fs.readFileSync(config(root), 'utf8'), /\[cs_office\]\n1 2 3 0 0 0 64 32\n\[de_dust2\]/)

  // A changed picture gets a new name, and the old sprite goes, so players download only the one in use.
  const old = 'frag16_ad_00000000.spr'
  fs.writeFileSync(path.join(root, 'cstrike/sprites', old), 'old')
  fs.writeFileSync(
    path.join(bundle, advertSprite),
    writeSprite({
      width: 8,
      height: 4,
      frames: [new Uint8Array(32).fill(1)],
      palette: new Uint8Array(PALETTE_SIZE * 3)
    })
  )
  prepare(root, bundle, { enabled: true, plugins: ['frag16_advert'] })
  const renamed = spriteName(fs.readFileSync(path.join(bundle, advertSprite)))
  assert.notEqual(renamed, name)
  assert.deepEqual(sprites(root).sort(), [renamed, 'frag16_smoke.spr'])

  // Turned off again, they are all removed, and a server never loses a sprite that isn't an advertisement's.
  fs.writeFileSync(path.join(root, 'cstrike/sprites/frag16_ad_logo.spr'), 'mine')
  prepare(root, bundle, { enabled: true, plugins: [] })
  assert.deepEqual(sprites(root).sort(), ['frag16_ad_logo.spr', 'frag16_smoke.spr'])
  assert.ok(!fs.existsSync(config(root)))
})

test('the advertisement is unavailable without its plugin, sprite or spots', t => {
  const bundle = fakeBundle(t)
  assert.ok(available(bundle, ['frag16_advert']))
  for (const file of ['frag16_advert.amxx', advertSprite, advertSpots]) {
    const kept = fs.readFileSync(path.join(bundle, file))
    fs.rmSync(path.join(bundle, file))
    assert.ok(!available(bundle, ['frag16_advert']), file)
    assert.throws(
      () => prepare(temp(t), bundle, { enabled: true, plugins: ['frag16_advert'] }),
      /Advertisement|AMX Mod X files are missing/
    )
    fs.writeFileSync(path.join(bundle, file), kept)
  }
})

test('the advertisement editor is installed only with its flag, and brings the advertisement plugin along', t => {
  const bundle = fakeBundle(t)
  const addons = (root: string) => path.join(root, 'cstrike/addons/amxmodx')
  const list = (root: string) => fs.readFileSync(path.join(addons(root), 'configs/plugins.ini'), 'utf8')
  const settings = { enabled: true, plugins: [] }

  // Without the flag it is not in the list, and not in the catalog.
  const root = temp(t)
  fakeGame(root)
  prepare(root, bundle, settings, defaultRules(), [], false)
  assert.doesNotMatch(list(root), /frag16_advert/)
  assert.ok(!catalog.some(plugin => plugin.id.includes('editor')))
  assert.ok(!fs.existsSync(path.join(addons(root), 'data/frag16_advert_spots.ini')))

  // With it, the bundle must have the editor, and then both plugins load, the sprite is installed and the saved file is
  // filled in from the bundle's spots.
  assert.ok(!available(bundle, [], true))
  assert.throws(() => prepare(temp(t), bundle, settings, defaultRules(), [], true), /AMX Mod X files are missing/)
  fs.writeFileSync(path.join(bundle, 'frag16_advert_editor.amxx'), 'test')
  assert.ok(available(bundle, [], true))
  prepare(root, bundle, settings, defaultRules(), [], true)
  assert.match(list(root), /frag16_advert\.amxx\nfrag16_advert_editor\.amxx/)
  assert.ok(fs.existsSync(path.join(addons(root), 'plugins/frag16_advert_editor.amxx')))
  assert.match(
    fs.readFileSync(path.join(addons(root), 'data/frag16_advert_spots.ini'), 'utf8'),
    /\[cs_office\]\n1 2 3 0 0 0 64 32\n\n\[de_dust2\]\n-1024 512 128.5 0 90 0 256 128\n/
  )

  // Chosen too, the advertisement plugin is listed once. Turned off again, the editor goes with the flag.
  prepare(root, bundle, { enabled: true, plugins: ['frag16_advert'] }, defaultRules(), [], true)
  assert.equal(list(root).match(/frag16_advert\.amxx/g)?.length, 1)
  prepare(root, bundle, settings, defaultRules(), [], false)
  assert.doesNotMatch(list(root), /frag16_advert/)
  assert.ok(fs.existsSync(path.join(addons(root), 'data/frag16_advert_spots.ini')), 'saved spots are never removed')
})
