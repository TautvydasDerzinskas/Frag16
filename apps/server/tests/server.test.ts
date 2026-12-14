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
  bundleName,
  catalog,
  gamedata,
  gamedataMismatch,
  gameLibrary,
  gameRevision,
  mapList,
  prepare,
  rulesPlugin,
  sounds,
  supported,
  validateAmxx,
  war3Config
} from '../src/main/amxx.ts'
import { defaults, saveSettings, validate } from '../src/main/config.ts'
import { stdioLink } from '../src/main/console.ts'
import { library, metamodPlatform, moduleFile } from '../src/main/libraries.ts'
import { plan, refreshConfig, saveAndRefresh } from '../src/main/launch.ts'
import { checkPort, parseInfo, parsePlayers, queryPlayers } from '../src/main/query.ts'
import { botPath, build } from '../src/main/runtime.ts'
import { type Run, schedule, Server } from '../src/main/server.ts'
import * as zombie from '../src/main/zombie.ts'
import { defaultRules } from '../src/shared/game.ts'
import { STOCK_MAPS } from '../src/shared/maps.ts'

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
  return bundle
}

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

test('new and existing profiles enforce required plugins and only known plugin IDs are accepted', () => {
  const { amxx, ...old } = defaults()
  const expected = supported ? ['ultimate_sounds', 'statsx', 'votekick', 'nadedrop', 'frag16_admin'] : []
  assert.deepEqual(amxx, { enabled: supported, plugins: expected })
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

  // The plugin's defaults: the description gives the limit, and the seconds from the first warning to the kick.
  const rules = fs.readFileSync(new URL('../native/plugins/ping_kicker.inc', import.meta.url), 'utf8')
  const define = (name: string) => Number(new RegExp(`^#define ${name} (\\d+)`, 'm').exec(rules)?.[1])
  assert.match(plugin.description, new RegExp(`above ${define('HP_MAX_PING')} ms`))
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
    'frag16_rules.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx\nwelcome.amxx'
  )
  assert.equal(
    list(second),
    'frag16_rules.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx'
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
    'modules/' + moduleFile('hamsandwich'),
    ...gamedata.map(file => 'data/' + file)
  ]) {
    assert.ok(fs.existsSync(path.join(amx, file)), file)
  }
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
    moduleFile('hamsandwich'),
    ...gamedata
  ]) {
    fs.unlinkSync(path.join(bundle, file))
    assert.throws(() => prepare(first, bundle, settings), /missing/)
    fs.writeFileSync(path.join(bundle, file), 'test')
  }
  assert.equal(
    list(first),
    'frag16_rules.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx'
  )
  assert.deepEqual(fs.readdirSync(path.join(first, 'cstrike/sound/frag16')).sort(), [...sounds].sort())
  assert.ok(fs.existsSync(path.join(first, 'cstrike/addons/amxmodx/data/lang/ultimate_sounds.txt')))
  fs.unlinkSync(path.join(bundle, 'source/sounds/prepare.wav'))
  assert.throws(() => prepare(first, bundle, settings), /missing/)
  fs.writeFileSync(path.join(bundle, 'source/sounds/prepare.wav'), 'test')
  assert.equal(
    list(second),
    'frag16_rules.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx'
  )
  const external = temp(t)
  fs.mkdirSync(path.join(external, 'cstrike/addons'), { recursive: true })
  assert.throws(() => prepare(external, bundle, settings), /unmanaged/)
})

test("every AMX Mod X server runs Frag16 Server's rules plugin, which reads the shield rule from amxx.cfg", t => {
  const bundle = fakeBundle(t)
  const root = temp(t)
  fakeGame(root)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  const config = () => fs.readFileSync(path.join(amx, 'configs/amxx.cfg'), 'utf8').split('\n')
  const none = { enabled: true, plugins: [] }
  prepare(root, bundle, none)
  assert.ok(config().includes('frag16_shield 0'), 'the shield is off by default')
  assert.ok(config().includes('frag16_bombtimer 1'), 'the bomb countdown is on by default')
  assert.ok(config().includes('csstats_rank 0'))
  assert.ok(fs.existsSync(path.join(amx, 'plugins', rulesPlugin)))
  assert.ok(fs.existsSync(path.join(amx, 'modules', moduleFile('cstrike'))))
  prepare(root, bundle, none, { ...defaultRules(), shield: true })
  assert.ok(config().includes('frag16_shield 1'))
  // A save while the server runs rewrites it, so the next map keeps the new rule.
  refreshConfig(root, { ...defaults(), amxx: none, rules: { ...defaultRules(), shield: false } })
  assert.ok(config().includes('frag16_shield 0'))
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
  prepare(root, bundle, settings)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  const read = (file: string) => fs.readFileSync(path.join(amx, file), 'utf8').trim()
  assert.equal(read('configs/modules.ini'), 'csx\ncstrike\nfakemeta\nhamsandwich\nengine\nfun')
  assert.equal(
    read('configs/plugins.ini'),
    'frag16_rules.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx\nwar3ft.amxx'
  )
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
  // Switching to another mode leaves no War3FT modules behind in the module list.
  prepare(root, bundle, { enabled: true, plugins: ['zombie_plague'] })
  assert.equal(read('configs/modules.ini'), 'csx\ncstrike\nfakemeta\nhamsandwich\nfun')
  assert.throws(() => validateAmxx({ enabled: true, plugins: ['zombie_plague', 'war3ft'] }), /one gameplay mode/)
})

test('CSDM and GunGame are game modes of our own that load the modules they use, one mode at a time', t => {
  const bundle = fakeBundle(t)
  const root = temp(t)
  fakeGame(root)
  const amx = path.join(root, 'cstrike/addons/amxmodx')
  const read = (file: string) => fs.readFileSync(path.join(amx, file), 'utf8').trim()
  const required =
    'frag16_rules.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx'
  for (const id of ['frag16_csdm', 'frag16_gungame']) {
    for (const name of ['fun', 'fakemeta', 'hamsandwich']) {
      const file = path.join(bundle, moduleFile(name))
      if (!fs.existsSync(file)) fs.writeFileSync(file, 'test')
    }
    assert.equal(available(bundle, [id]), true)
    prepare(root, bundle, { enabled: true, plugins: [id] })
    assert.equal(read('configs/plugins.ini'), `${required}\n${id}.amxx`)
    assert.equal(read('configs/modules.ini'), 'csx\ncstrike\nfakemeta\nhamsandwich\nfun')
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

// War3FT's config keeps the XP each kill earns quiet (wc3_show_kill_obj 0), so players never saw it, and the web
// client's XP pop-up had nothing to show for kills. It also sets two settings War3FT doesn't register, which the server
// warned about at every start. These are its lines as the pinned revision ships them.
test("War3FT's config tells players the XP kills earn and sets only settings War3FT has", () => {
  const shipped = [
    '// Experience Options',
    '',
    'wc3_xp_multiplier\t1.0\t\t// set the level required to gain a level as a multiple (default 1.0)',
    'wc3_xp_weap_multiplier\t1\t\t// Award XP based on the weapon used (default is 1)',
    'wc3_min_players\t\t2\t\t// Minimum amount of players needed b4 awarding XP (default is 2)',
    'wc3_show_objectives\t1\t\t// If enabled, will display message in chat to show XP they gain (default is 1)',
    'wc3_show_kill_obj\t0\t\t// Shows how much XP you gain for killing someone (each kill, default is 0)',
    'wc3_xp_radius\t\t750\t\t// Radius to give XP to teammates near where the special objective is completed',
    ''
  ]
  assert.deepEqual(war3Config(shipped.join('\r\n')).split('\r\n'), [
    ...shipped.slice(0, 3),
    shipped[4],
    shipped[5],
    'wc3_show_kill_obj\t1\t\t// Shows how much XP you gain for killing someone (each kill, default is 0)',
    ''
  ])
  assert.equal(war3Config('wc3_show_kill_obj "0"\n'), 'wc3_show_kill_obj 1\n')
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
    'frag16_rules.amxx\nultimate_sounds.amxx\nstatsx.amxx\nvotekick.amxx\nnadedrop.amxx\nfrag16_admin.amxx'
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
})

test('plugin diagnostics are read-only and available only for AMX servers', () => {
  const server = new Server(() => {
    throw Error('Not launched in this test.')
  })
  const sent: string[] = []
  const child = { stdin: { write: (cmd: string) => sent.push(cmd) } } as unknown as ChildProcessWithoutNullStreams
  const run = { settings: defaults(), child, link: stdioLink(child) } as unknown as Run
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
  server.run = { settings: defaults(), child, link: stdioLink(child) } as unknown as Run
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
