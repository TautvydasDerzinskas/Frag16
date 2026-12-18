// The advertisement plugin's files. native/plugins/frag16_advert.sma precaches its picture while the server loads, before
// amxx.cfg runs, so it reads a file prepare() wrote (configs/frag16_advert.ini) rather than console variables.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { parseSpots, spotLine, SpotsError, spotsFor, type SpotsByMap, writeSpots } from '../shared/advert-spots.ts'
import { readSprite } from '../shared/sprite.ts'

/** The plugin's catalog id. */
export const advertId = 'frag16_advert'
/** The placeholder sprite and the spots every map has, in the AMX Mod X bundle. */
export const advertSprite = 'sprites/frag16_advert.spr'
export const advertSpots = 'adverts/spots.ini'
/** The plugin's file under amxmodx/configs. */
export const advertConfig = 'frag16_advert.ini'

const SPRITE_PREFIX = 'frag16_ad_'
const spritePattern = /^frag16_ad_[0-9a-f]{8}\.spr$/

/** The bundle files the plugin needs. */
export const advertFiles = [advertSprite, advertSpots]

/** The placement editor's plugin file, which only a server started with FRAG16_ADVERT_EDITOR=1 installs. */
export const advertEditorPlugin = 'frag16_advert_editor.amxx'
/** The spots the editor saves, under amxmodx in the addons folder: a section per map, in the format of spots.ini. */
export const advertSavedSpots = 'amxmodx/data/frag16_advert_spots.ini'
const SAVED_HEADER = 'Spots saved by the advertisement editor (/ad). Merge them into the repo with adverts:import.'

/** Whether the placement editor is on: a development switch, read from the environment of the app or the container. */
export const advertEditor = (env: NodeJS.ProcessEnv = process.env): boolean => env.FRAG16_ADVERT_EDITOR === '1'

/**
 * The repo's spots with the editor's saved ones over them: a saved map replaces the repo's, and a saved map with no
 * spots (all deleted in the editor) has none. Maps the editor never saved are kept.
 */
export function mergeSpots(repo: SpotsByMap, saved: SpotsByMap): SpotsByMap {
  const merged: SpotsByMap = new Map([...repo].map(([map, list]) => [map, [...list]]))
  for (const [map, list] of saved) {
    if (list.length) merged.set(map, [...list])
    else merged.delete(map)
  }
  return merged
}

/** The spots saved in an engine's addons folder: none without the file. A file that can't be read throws. */
export function readSavedSpots(addons: string): SpotsByMap {
  const file = path.join(addons, advertSavedSpots)
  return fs.existsSync(file) ? parseSpots(fs.readFileSync(file, 'utf8')) : new Map()
}

/**
 * Fills the editor's saved file with the repo's spots for every map it has no section for, and returns what it holds.
 * A saved file that can't be read is kept as `.broken` and started again.
 */
export function seedSavedSpots(addons: string, repo: SpotsByMap): SpotsByMap {
  const file = path.join(addons, advertSavedSpots)
  let saved: SpotsByMap
  try {
    saved = readSavedSpots(addons)
  } catch (error) {
    if (!(error instanceof SpotsError)) throw error
    fs.renameSync(file, file + '.broken')
    saved = new Map()
  }
  const missing = [...repo].filter(([map]) => !saved.has(map))
  if (!missing.length) return saved
  const seeded: SpotsByMap = new Map([...saved, ...missing])
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, writeSpots(seeded, SAVED_HEADER, true))
  return seeded
}

/** The name a sprite is installed under: clients cache sprites by name, so a changed picture needs a changed name. */
export function spriteName(bytes: Uint8Array): string {
  return `${SPRITE_PREFIX}${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.spr`
}

/**
 * The plugin's file: the sprite, its size in pixels, and under each map's `[name]` the spots on it. The plugin reads the
 * section of the map it runs.
 */
export function advertConfigText(sprite: string, width: number, height: number, spots: SpotsByMap): string {
  const sections = [...spots]
    .filter(([, list]) => list.length)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .flatMap(([map, list]) => [`[${map}]`, ...list.map(spotLine)])
  return ['; Written by Frag16 Server.', `sprite ${sprite}`, `size ${width} ${height}`, ...sections, ''].join('\n')
}

/** The spots in the bundle for these maps: all of its maps when none are given. A bundle without the file has none. */
export function bundleSpots(bundle: string, maps: readonly string[] = []): SpotsByMap {
  const file = path.join(bundle, advertSpots)
  const all = fs.existsSync(file) ? parseSpots(fs.readFileSync(file, 'utf8')) : new Map()
  return maps.length ? spotsFor(all, maps) : all
}

/** Removes every advertisement sprite the server has installed. */
export function removeAdvertSprites(root: string): void {
  const folder = path.join(root, 'cstrike', 'sprites')
  if (!fs.existsSync(folder)) return
  for (const file of fs.readdirSync(folder)) {
    if (spritePattern.test(file)) fs.rmSync(path.join(folder, file), { force: true })
  }
}

/**
 * Installs the advertisement's sprite as `cstrike/sprites/frag16_ad_<hash>.spr` and writes the plugin's file, or with
 * the plugin off removes what an earlier launch installed. Sprites of an earlier picture are removed, so the files a
 * player downloads are the ones in use. `picture` is the host's own sprite, where they uploaded one, in place of the placeholder. `maps` are the server's maps; with none, every map the bundle has spots for.
 * With the editor on, the plugin is installed whatever `enabled` says, and the spots are the editor's saved ones, which
 * are first filled in from the bundle's for the maps they lack.
 */
export function installAdvert(
  root: string,
  addons: string,
  bundle: string,
  enabled: boolean,
  maps: readonly string[] = [],
  editor = false,
  picture?: Uint8Array
): void {
  const config = path.join(addons, 'amxmodx/configs', advertConfig)
  removeAdvertSprites(root)
  fs.rmSync(config, { force: true })
  if (!enabled && !editor) return
  const bytes = picture ?? fs.readFileSync(path.join(bundle, advertSprite))
  const { width, height } = readSprite(bytes)
  const name = spriteName(bytes)
  fs.mkdirSync(path.join(root, 'cstrike', 'sprites'), { recursive: true })
  fs.writeFileSync(path.join(root, 'cstrike', 'sprites', name), bytes)
  const spots = editor ? seedSavedSpots(addons, bundleSpots(bundle)) : bundleSpots(bundle)
  fs.writeFileSync(
    config,
    advertConfigText('sprites/' + name, width, height, maps.length ? spotsFor(spots, maps) : spots)
  )
}
