// The maps a server offers in each game mode: the stock maps and Frag16's map pack, where Zombie Plague's zm_ maps and
// GunGame's gg_ maps show only on servers running that mode, and first there. The lists are frag16.com's
// (packages/protocol/src/maps.ts), which also has each map's picture. Shared by the main process, which checks
// settings and launches the server, and the renderer, which lists the maps.
import { ALL_PACK_MAPS, MODE_MAPS, mapsForMode, PACK_MAPS } from '../../../../packages/protocol/src/maps.ts'
import { type GameMode, MODE_NAMES, modeOf } from './modes.ts'
import type { PoolEntry, Settings } from './types.ts'

/** The stock maps, the most played first: how the map lists show them. */
export const STOCK_MAPS: readonly string[] = [
  'de_dust2',
  'de_inferno',
  'de_nuke',
  'de_dust',
  'de_train',
  'de_aztec',
  'de_cbble',
  'cs_office',
  'cs_italy',
  'cs_assault',
  'cs_militia',
  'as_oilrig',
  'cs_747',
  'cs_backalley',
  'cs_estate',
  'cs_havana',
  'cs_siege',
  'de_airstrip',
  'de_chateau',
  'de_piranesi',
  'de_prodigy',
  'de_storm',
  'de_survivor',
  'de_torn',
  'de_vertigo'
]

/** Every map a server can run in some game mode. */
export const ALL_MAPS: readonly string[] = [...STOCK_MAPS, ...ALL_PACK_MAPS]

/** The maps a server running `mode` offers: its own maps first, then the stock maps and the pack's other maps. */
export const mapsFor = (mode: GameMode): string[] => mapsForMode(mode, STOCK_MAPS)

/** The map is Frag16's map pack's, not one the game comes with. */
export const inPack = (map: string): boolean => ALL_PACK_MAPS.includes(map)

/** A labelled part of a map list. */
export type MapGroup = { label: string; maps: string[] }

/** The pack's maps a server running `mode` lists first, under the mode's name: none for a mode without its own. */
const modeMaps = (mode: GameMode): readonly string[] =>
  Object.hasOwn(MODE_MAPS, mode) ? MODE_MAPS[mode as keyof typeof MODE_MAPS] : []

/**
 * `maps` (the list of a server running `mode`, from mapsFor) in the groups the map selectors show, each map in one:
 * the mode's own maps under its name, the maps the game comes with, then the map pack's others. Empty groups are left
 * out.
 */
export function mapGroups(maps: readonly string[], mode: GameMode): MapGroup[] {
  const own = modeMaps(mode)
  const of = (list: readonly string[]) => maps.filter(map => list.includes(map) && !own.includes(map))
  return [
    { label: `${MODE_NAMES[mode]} maps`, maps: maps.filter(map => own.includes(map)) },
    { label: 'Counter-Strike 1.6', maps: of(STOCK_MAPS) },
    { label: 'Frag16 map pack', maps: of(PACK_MAPS) }
  ].filter(group => group.maps.length > 0)
}

/** Minutes a map plays in a rotation the app makes. */
const MINUTES = 20

/** A new server's map and rotation in `mode`: the first three maps it offers, starting on the first. */
export function startingMaps(mode: GameMode): Pick<Settings, 'map' | 'pool'> {
  const maps = mapsFor(mode)
  return { map: maps[0] ?? 'de_dust2', pool: maps.slice(0, 3).map(map => ({ map, minutes: MINUTES })) }
}

/**
 * The settings with a map and rotation their game mode offers, as after the mode changes: a map it doesn't offer gives
 * way to the mode's first map, and the rotation loses the maps it doesn't offer. A rotation left with fewer than two
 * maps takes the mode's first ones, so it keeps rotating.
 */
export function fitMaps<T extends Pick<Settings, 'map' | 'pool' | 'rotate' | 'amxx'>>(settings: T): T {
  const mode = modeOf(settings)
  const offered = mapsFor(mode)
  const start = startingMaps(mode)
  const kept = settings.pool.filter(entry => offered.includes(entry.map))
  const pool: PoolEntry[] =
    settings.rotate && kept.length < 2
      ? [...kept, ...start.pool.filter(entry => !kept.some(other => other.map === entry.map))]
      : kept
  const map = offered.includes(settings.map) ? settings.map : start.map
  return { ...settings, map, pool }
}
