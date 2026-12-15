// Frag16's map pack on a server (github.com/TautvydasDerzinskas/frag16-maps): community maps beside the stock ones, with
// the files they need (textures, models, sounds, skies) and YaPB's graph for each. The desktop apps and the Docker image
// ship it as a folder (scripts/fetch-maps.ts), laid out as:
//   cstrike/   the maps and their files, as in the game folder
//   graphs/    the bots' graph of each map
// An engine folder reads cstrike/ as its cstrike_downloads: Xash3D FWGS searches that folder after the engine folder's
// own cstrike and before Valve's read-only game data, so the pack's files never take the place of the server's own
// (configs, plugins' files), and no engine folder needs a copy. The link is made at each launch, so the server finds
// the pack wherever this app's files are now, however the game data got here.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { ALL_MAPS, inPack } from '../shared/maps.ts'

/** The pack's folder: under build/ in a checkout (scripts/fetch-maps.ts), the app's resources, and the image's /opt. */
export const PACK_FOLDER = 'map-pack'
/** The pack's folder of game files, which the engine reads. */
export const PACK_FILES = 'cstrike'
/** The pack's folder of YaPB graphs. */
export const PACK_GRAPHS = 'graphs'
/** Where an engine folder reads the pack's game files from: a search path FWGS mounts for the cstrike game. */
export const PACK_MOUNT = 'cstrike_downloads'
/** Beside the graphs it copied, what the pack's graphs were, so it can tell a graph changed since from its own. */
export const GRAPH_STAMP = '.frag16-pack.json'

const isFile = (file: string) => !!fs.statSync(file, { throwIfNoEntry: false })?.isFile()
const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex')

/** `folder`, made absolute, when a map pack is there, or null: a build that skipped fetching it has none. */
export function packAt(folder: string): string | null {
  const pack = path.resolve(folder)
  return fs.statSync(path.join(pack, PACK_FILES, 'maps'), { throwIfNoEntry: false })?.isDirectory() ? pack : null
}

// Only real BSPs with console-safe names are candidates for the selectors and launch settings.
export function packMaps(pack: string | null): string[] {
  if (!pack) return []
  try {
    return fs
      .readdirSync(path.join(pack, PACK_FILES, 'maps'), { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith('.bsp'))
      .map(entry => entry.name.slice(0, -4))
      .filter(inPack)
      .sort()
  } catch {
    return []
  }
}

export const extraMaps = (pack: string | null) => packMaps(pack).filter(map => !ALL_MAPS.includes(map))

/** The pack's BSP of `map`, when `pack` has it. */
export function packMap(pack: string | null, map: string): string | undefined {
  if (!pack || !inPack(map)) return undefined
  const file = path.join(pack, PACK_FILES, 'maps', map + '.bsp')
  return isFile(file) ? file : undefined
}

/** The maps of `maps` this build can run: the game's own, and the pack's that `pack` has. */
export const runnable = (maps: readonly string[], pack: string | null): string[] =>
  maps.filter(map => !inPack(map) || packMap(pack, map) !== undefined)

/** The link points at `target`, which exists. */
function linksTo(link: string, target: string): boolean {
  try {
    return fs.realpathSync(link) === fs.realpathSync(target)
  } catch {
    return false
  }
}

/**
 * Points the engine folder's cstrike_downloads at the pack's game files, or, without a pack, removes a link left from
 * one. A link elsewhere (this app's files at an older place) is replaced, and so is an empty folder. On Windows it is a
 * junction, which needs no administrator.
 */
export function linkPack(root: string, pack: string | null): void {
  const link = path.join(root, PACK_MOUNT)
  let stat = fs.lstatSync(link, { throwIfNoEntry: false })
  if (stat?.isDirectory() && fs.readdirSync(link).length === 0) {
    fs.rmdirSync(link)
    stat = undefined
  }
  if (stat && !stat.isSymbolicLink())
    throw Error(`${link} is in the way of Frag16's map pack. Move it out of the engine folder.`)
  const target = pack && path.join(pack, PACK_FILES)
  if (stat && target && linksTo(link, target)) return
  if (stat) fs.unlinkSync(link)
  if (target) fs.symlinkSync(target, link, 'junction')
}

/**
 * Copies the pack's graphs into YaPB's graph folder, where it looks first for a map's graph. A graph the host or YaPB
 * changed after the pack put it there stays; one the pack put there and a newer pack changed is updated.
 */
export function installGraphs(root: string, pack: string | null): void {
  const from = pack && path.join(pack, PACK_GRAPHS)
  if (!from || !fs.existsSync(from)) return
  const to = path.join(root, 'cstrike', 'addons', 'yapb', 'data', 'graph')
  fs.mkdirSync(to, { recursive: true })
  const stampFile = path.join(to, GRAPH_STAMP)
  const copied: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  try {
    const record: unknown = JSON.parse(fs.readFileSync(stampFile, 'utf8'))
    if (record && typeof record === 'object' && !Array.isArray(record)) Object.assign(copied, record)
  } catch {
    // None copied yet, or a damaged record: every graph there is then the host's.
  }
  for (const name of fs.readdirSync(from).filter(file => file.endsWith('.graph'))) {
    const data = fs.readFileSync(path.join(from, name))
    const hash = sha256(data)
    const target = path.join(to, name)
    const current = isFile(target) ? sha256(fs.readFileSync(target)) : undefined
    if (current !== undefined && current !== copied[name]) continue
    if (current !== hash) fs.writeFileSync(target, data)
    copied[name] = hash
  }
  fs.writeFileSync(stampFile, JSON.stringify(copied, null, 2) + '\n')
}
