import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { supported, validateAmxx } from '../src/main/amxx.ts'
import { defaults, validate } from '../src/main/config.ts'
import { checkData, checkMaps } from '../src/main/launch.ts'
import { GRAPH_STAMP, installGraphs, linkPack, PACK_MOUNT, packAt, packMap, runnable } from '../src/main/map-pack.ts'
import { fitMaps, mapGroups, mapsFor, STOCK_MAPS, startingMaps } from '../src/shared/maps.ts'
import { GAME_MODES, withMode } from '../src/shared/modes.ts'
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

test('the engine folder reads the pack through cstrike_downloads', t => {
  const root = temp(t)
  const link = path.join(root, PACK_MOUNT)
  const pack = fakePack(t, ['de_mirage'])
  linkPack(root, pack)
  assert.ok(fs.lstatSync(link).isSymbolicLink())
  assert.ok(fs.existsSync(path.join(link, 'maps/de_mirage.bsp')))

  // Kept while it points at the pack; moved when the pack moves.
  const before = fs.lstatSync(link).ino
  linkPack(root, pack)
  assert.equal(fs.lstatSync(link).ino, before)
  const moved = fakePack(t, ['de_alps'])
  linkPack(root, moved)
  assert.ok(fs.existsSync(path.join(link, 'maps/de_alps.bsp')))
  assert.ok(!fs.existsSync(path.join(link, 'maps/de_mirage.bsp')))

  // A build without the pack removes the link; a link to a pack that's gone is replaced.
  linkPack(root, null)
  assert.equal(fs.lstatSync(link, { throwIfNoEntry: false }), undefined)
  linkPack(root, null)
  fs.symlinkSync(path.join(root, 'gone'), link, 'junction')
  linkPack(root, pack)
  assert.ok(fs.existsSync(path.join(link, 'maps/de_mirage.bsp')))

  // An empty folder gives way; one with files is the host's, and stays.
  fs.unlinkSync(link)
  fs.mkdirSync(link)
  linkPack(root, pack)
  assert.ok(fs.lstatSync(link).isSymbolicLink())
  fs.unlinkSync(link)
  write(path.join(link, 'maps/mine.bsp'))
  assert.throws(() => linkPack(root, pack), /in the way of Frag16's map pack/)
  assert.ok(fs.existsSync(path.join(link, 'maps/mine.bsp')))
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
