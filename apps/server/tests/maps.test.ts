import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { supported, validateAmxx } from '../src/games/cs16/amxx.ts'
import { defaults, validate } from '../src/main/config.ts'
import { checkData, checkMaps } from '../src/games/cs16/launch.ts'
import { clientPaths } from '../src/main/client-files.ts'
import {
  GRAPH_STAMP,
  installGraphs,
  packAt,
  packMap,
  placeFile,
  placePack,
  PLACED_LIST,
  removePack,
  runnable
} from '../src/games/cs16/map-pack.ts'
import { fitMaps, mapGroups, mapsFor, STOCK_MAPS, startingMaps } from '../src/games/cs16/maps.ts'
import { withMode } from '../src/games/cs16/modes.ts'
import { GAME_MODES } from '../src/shared/modes.ts'
import type { Settings } from '../src/shared/types.ts'

function temp(t: TestContext): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-maps-'))
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  return folder
}

function write(file: string, data: string | Buffer = ''): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, data)
}

/** A map pack with `maps` and a graph for each. */
function fakePack(t: TestContext, maps: string[]): string {
  const pack = temp(t)
  for (const map of maps) {
    write(path.join(pack, 'cstrike/maps', map + '.bsp'), map)
    write(path.join(pack, 'graphs', map + '.graph'), 'graph of ' + map)
  }
  return pack
}

/** Settings running `mode` (AMX Mod X with its plugin), as a server keeps them. */
const running = (mode: (typeof GAME_MODES)[number], settings: Settings = defaults()): Settings => ({
  ...settings,
  amxx: validateAmxx({ enabled: true, plugins: withMode(settings.amxx.plugins, mode) })
})

const zombieMaps = (maps: readonly string[]) => maps.filter(map => map.startsWith('zm_'))
const gunGameMaps = (maps: readonly string[]) => maps.filter(map => map.startsWith('gg_'))

test('Zombie Plague and GunGame maps show only on their mode, and first there', () => {
  for (const mode of GAME_MODES) {
    const maps = mapsFor(mode)
    assert.equal(new Set(maps).size, maps.length, mode)
    assert.ok(
      STOCK_MAPS.every(map => maps.includes(map)),
      mode
    )
    assert.equal(zombieMaps(maps).length > 0, mode === 'zombie', mode)
    assert.equal(gunGameMaps(maps).length > 0, mode === 'gungame', mode)
  }
  assert.ok(mapsFor('zombie')[0]?.startsWith('zm_'))
  assert.ok(mapsFor('gungame')[0]?.startsWith('gg_'))
  assert.equal(mapsFor('classic')[0], 'de_dust2')
})

test('the map selectors group a mode’s maps, the stock maps and the pack’s', () => {
  for (const mode of GAME_MODES) {
    const maps = mapsFor(mode)
    assert.deepEqual(
      mapGroups(maps, mode).flatMap(group => group.maps),
      maps,
      `${mode}: the groups keep every map once, in order`
    )
  }
  const groups = mapGroups(mapsFor('zombie'), 'zombie')
  assert.deepEqual(
    groups.map(group => group.label),
    ['Zombie Plague maps', 'Counter-Strike 1.6', 'Frag16 map pack']
  )
  assert.deepEqual(groups[0]?.maps, ['zm_dust2', 'zm_gorod_new', 'zm_kievpass', 'de_pripyat'])
  assert.deepEqual(
    mapGroups(mapsFor('classic'), 'classic').map(group => group.label),
    ['Counter-Strike 1.6', 'Frag16 map pack']
  )
  const pack = (mode: (typeof GAME_MODES)[number]) =>
    mapGroups(mapsFor(mode), mode).find(group => group.label === 'Frag16 map pack')?.maps ?? []
  assert.ok(pack('classic').includes('cs_deathmatch'), 'a map that suits GunGame is the pack’s elsewhere')
  assert.ok(!pack('gungame').includes('cs_deathmatch'), 'and under GunGame’s name there')
  assert.deepEqual(mapGroups(STOCK_MAPS, 'classic'), [{ label: 'Counter-Strike 1.6', maps: [...STOCK_MAPS] }])
})

test('a new server starts on its mode’s maps', { skip: !supported }, () => {
  const zombie = defaults('zombie')
  assert.equal(zombie.map, 'zm_dust2')
  assert.deepEqual(
    zombie.pool.map(entry => entry.map),
    mapsFor('zombie').slice(0, 3)
  )
  assert.deepEqual(validate(zombie), zombie, 'the defaults need no fitting')
  assert.equal(defaults('gungame').map, mapsFor('gungame')[0])
  assert.equal(defaults().map, 'de_dust2')
  assert.deepEqual(
    startingMaps('classic').pool.map(entry => entry.map),
    ['de_dust2', 'de_inferno', 'de_nuke']
  )
})

test('a mode change takes the server and its rotation off the other mode’s maps', { skip: !supported }, () => {
  const zombie: Settings = {
    ...running('zombie'),
    map: 'zm_gorod_new',
    rotate: true,
    pool: [
      { map: 'zm_dust2', minutes: 15 },
      { map: 'de_dust2', minutes: 25 },
      { map: 'zm_gorod_new', minutes: 15 }
    ]
  }
  assert.deepEqual(validate(zombie), zombie, 'a zombie server keeps its maps')

  // To GunGame: the zombie maps go, and the rotation, left with one map, takes GunGame's first ones it lacks.
  const gunGame = validate(running('gungame', zombie))
  assert.equal(gunGame.map, mapsFor('gungame')[0])
  assert.deepEqual(gunGame.pool, [
    { map: 'de_dust2', minutes: 25 },
    ...mapsFor('gungame')
      .slice(0, 3)
      .filter(map => map !== 'de_dust2')
      .map(map => ({ map, minutes: 20 }))
  ])

  // To Classic, with the rotation off: the pool keeps only what Classic offers, and no maps are added.
  const classic = validate(running('classic', { ...zombie, rotate: false }))
  assert.equal(classic.map, 'de_dust2')
  assert.deepEqual(classic.pool, [{ map: 'de_dust2', minutes: 25 }])

  // A map both modes offer stays.
  assert.equal(validate(running('gungame', { ...zombie, map: 'de_mirage' })).map, 'de_mirage')
})

test('fitMaps leaves settings that fit alone', () => {
  const settings = running('classic')
  assert.deepEqual(fitMaps(settings), settings)
})

test('the pack is found where a build put it, and lists the maps it has', t => {
  const pack = fakePack(t, ['de_mirage', 'zm_dust2'])
  assert.equal(packAt(pack), pack)
  assert.equal(packAt(path.relative(process.cwd(), pack)), pack, 'made absolute')
  assert.equal(packAt(temp(t)), null)
  assert.equal(packMap(pack, 'de_mirage'), path.join(pack, 'cstrike/maps/de_mirage.bsp'))
  assert.equal(packMap(pack, 'de_alps'), undefined, 'a map the pack lacks')
  assert.equal(packMap(pack, 'de_dust2'), undefined, 'a stock map is never the pack’s')
  assert.equal(packMap(null, 'de_mirage'), undefined)
  assert.deepEqual(runnable(['de_dust2', 'de_mirage', 'de_alps', 'zm_dust2'], pack), [
    'de_dust2',
    'de_mirage',
    'zm_dust2'
  ])
  assert.deepEqual(runnable(['de_dust2', 'de_mirage'], null), ['de_dust2'])
})

test('a pack map needs the pack, not a copy in the game folder', t => {
  const folder = temp(t)
  for (const file of ['valve/gfx.wad', 'cstrike/liblist.gam', 'cstrike/maps/de_dust2.bsp'])
    write(path.join(folder, file))
  const pack = fakePack(t, ['de_mirage'])
  checkData(folder, 'de_mirage', pack)
  assert.throws(() => checkData(folder, 'de_mirage', null), /de_mirage is in Frag16's map pack, which this build lacks/)
  assert.throws(() => checkData(folder, 'de_alps', pack), /de_alps is in Frag16's map pack/)
  assert.throws(() => checkData(folder, 'de_inferno', pack), /Missing cstrike\/maps\/de_inferno\.bsp/)
  const settings: Settings = {
    ...defaults(),
    folder,
    rotate: true,
    pool: [
      { map: 'de_dust2', minutes: 20 },
      { map: 'de_mirage', minutes: 20 }
    ]
  }
  checkMaps(settings, pack)
  assert.throws(() => checkMaps(settings, null), /de_mirage/)
})

test("the pack's files go in the server's own cstrike folder, and never over a file there", t => {
  const root = temp(t)
  const game = path.join(root, 'cstrike')
  const pack = fakePack(t, ['de_mirage', 'de_alps'])
  write(path.join(pack, 'cstrike/sound/ambience/wind.wav'), 'pack')
  write(path.join(game, 'sound/ambience/wind.wav'), 'mine')
  // The link servers read the pack through before goes.
  fs.symlinkSync(path.join(pack, 'cstrike'), path.join(root, 'cstrike_downloads'), 'junction')
  removePack(root)
  assert.equal(fs.lstatSync(path.join(root, 'cstrike_downloads'), { throwIfNoEntry: false }), undefined)
  placePack(root, pack)
  assert.ok(fs.statSync(path.join(game, 'maps/de_mirage.bsp')).isFile())
  assert.equal(fs.readFileSync(path.join(game, 'sound/ambience/wind.wav'), 'utf8'), 'mine')

  // Another pack takes the first one's place, even when the first is gone.
  fs.rmSync(pack, { recursive: true })
  removePack(root)
  placePack(root, fakePack(t, ['de_alps']))
  assert.deepEqual(fs.readdirSync(path.join(game, 'maps')), ['de_alps.bsp'])

  // Without a pack its files go; the server's stay.
  removePack(root)
  placePack(root, null)
  assert.deepEqual(fs.readdirSync(path.join(game, 'maps')), [])
  assert.equal(fs.readFileSync(path.join(game, 'sound/ambience/wind.wav'), 'utf8'), 'mine')
  assert.equal(fs.existsSync(path.join(game, PLACED_LIST)), false)
})

test("a host's own cstrike_downloads folder, and a file put in place of the pack's, stay", t => {
  const root = temp(t)
  const map = path.join(root, 'cstrike/maps/de_mirage.bsp')
  write(path.join(root, 'cstrike_downloads/maps/mine.bsp'))
  write(path.join(root, 'cstrike/server.cfg'))
  placePack(root, fakePack(t, ['de_mirage']))
  fs.unlinkSync(map)
  write(map, 'another version')
  removePack(root)
  assert.equal(fs.readFileSync(map, 'utf8'), 'another version')
  assert.ok(fs.existsSync(path.join(root, 'cstrike_downloads/maps/mine.bsp')))
})

test('a damaged list of placed files removes nothing outside the folder', t => {
  const root = temp(t)
  const outside = path.join(root, 'keep.txt')
  write(outside, 'keep')
  const { size, mtimeMs } = fs.statSync(outside)
  const list = path.join(root, 'cstrike', PLACED_LIST)
  write(list, JSON.stringify([{ path: '../keep.txt', source: outside, size, mtimeMs }, null]))
  removePack(root)
  assert.ok(fs.existsSync(outside))
  write(list, 'not json')
  removePack(root)
})

test("where links aren't allowed the pack's files are copied, and are still told from the server's own", t => {
  const root = temp(t)
  const pack = fakePack(t, ['de_mirage'])
  const source = path.join(pack, 'cstrike/maps/de_mirage.bsp')
  fs.utimesSync(source, 1e9, 1e9)
  const target = path.join(root, 'cstrike/maps/de_mirage.bsp')
  write(path.join(root, 'cstrike/maps/own.bsp'))
  const refuse = () => {
    throw Error('EPERM')
  }
  for (const hardLink of [fs.linkSync, refuse]) {
    placeFile(source, target, refuse, hardLink)
    assert.ok(fs.lstatSync(target).isFile())
    assert.deepEqual(clientPaths(path.join(root, 'cstrike'), pack), ['maps/own.bsp'])
    fs.unlinkSync(target)
  }
})

test('the pack’s bot graphs go where YaPB looks first, and never over the host’s', t => {
  const root = temp(t)
  const graphs = path.join(root, 'cstrike/addons/yapb/data/graph')
  const graph = (map: string) => fs.readFileSync(path.join(graphs, map + '.graph'), 'utf8')
  const pack = fakePack(t, ['de_mirage', 'de_alps', 'de_ancient'])
  write(path.join(graphs, 'de_alps.graph'), 'the host’s own')
  installGraphs(root, pack)
  assert.equal(graph('de_mirage'), 'graph of de_mirage')
  assert.equal(graph('de_alps'), 'the host’s own', 'a graph that was there first stays')

  // A newer pack updates the graphs it put there, but not one YaPB or the host changed since.
  write(path.join(pack, 'graphs/de_mirage.graph'), 'better graph of de_mirage')
  write(path.join(pack, 'graphs/de_ancient.graph'), 'better graph of de_ancient')
  write(path.join(graphs, 'de_ancient.graph'), 'edited in game')
  installGraphs(root, pack)
  assert.equal(graph('de_mirage'), 'better graph of de_mirage')
  assert.equal(graph('de_ancient'), 'edited in game')

  // A damaged record leaves every graph alone.
  write(path.join(graphs, GRAPH_STAMP), '{')
  write(path.join(pack, 'graphs/de_mirage.graph'), 'newest graph of de_mirage')
  installGraphs(root, pack)
  assert.equal(graph('de_mirage'), 'better graph of de_mirage')

  // Nothing to do without a pack.
  const empty = temp(t)
  installGraphs(empty, null)
  assert.deepEqual(fs.readdirSync(empty), [])
})
