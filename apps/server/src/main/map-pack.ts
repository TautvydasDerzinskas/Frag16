// Frag16's map pack on a server (github.com/TautvydasDerzinskas/frag16-maps): community maps beside the stock ones, with
// the files they need (textures, models, sounds, skies) and YaPB's graph for each. The desktop apps and the Docker image
// ship it as a folder (scripts/fetch-maps.ts), laid out as:
//   cstrike/   the maps and their files, as in the game folder
//   graphs/    the bots' graph of each map
// Each launch puts cstrike/'s files in the engine folder's own cstrike, which the engine reads before Valve's read-only
// game data. They are links where the system allows it, so no engine folder needs a copy. The pack's files never take the
// place of the server's own (configs, plugins' files), and Valve's game data is never written to. The next launch takes
// them out and puts them in again, so the server finds the pack wherever this app's files are now.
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
/** In an engine folder's cstrike, the list of the pack's files put there. */
export const PLACED_LIST = '.frag16-pack-files.json'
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

type Placed = { path: string; source: string; size: number; mtimeMs: number }

/** Two files with this size and time are the same file, or one a copy of the other (copies keep the time). */
const sameFile = (a: { size: number; mtimeMs: number }, b: { size: number; mtimeMs: number }): boolean =>
  a.size === b.size && Math.abs(a.mtimeMs - b.mtimeMs) < 2000

/** `file`, at `name` in the server's cstrike folder, is the pack's rather than the server's own. */
export function fromPack(pack: string | null | undefined, name: string, file: { size: number; mtimeMs: number }) {
  const source = pack && fs.statSync(path.join(pack, PACK_FILES, name), { throwIfNoEntry: false })
  return !!source && sameFile(source, file)
}

function readPlaced(list: string): Placed[] {
  try {
    const placed: unknown = JSON.parse(fs.readFileSync(list, 'utf8'))
    if (!Array.isArray(placed)) return []
    return (placed as Partial<Placed>[]).filter(
      (item): item is Placed =>
        typeof item?.path === 'string' &&
        path.posix.normalize(item.path) === item.path &&
        !/^(\.\.|\/)|[\\:]/.test(item.path) &&
        typeof item.source === 'string' &&
        typeof item.size === 'number' &&
        typeof item.mtimeMs === 'number'
    )
  } catch {
    // Nothing placed yet, or a damaged list: files already there then stay, as the server's own.
    return []
  }
}

/**
 * Takes the pack's files out of the engine folder's cstrike again. A file that is no longer the one put there stays.
 * It runs before plugins' files are written: writing over a link would change the pack itself.
 */
export function removePack(root: string): void {
  // Until version 1.14 the engine read the pack through this link; FWGS's servers stopped reading that folder.
  const old = path.join(root, 'cstrike_downloads')
  if (fs.lstatSync(old, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(old)
  const list = path.join(root, 'cstrike', PLACED_LIST)
  for (const item of readPlaced(list)) {
    const file = path.join(root, 'cstrike', item.path)
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    const ours = stat?.isSymbolicLink() ? fs.readlinkSync(file) === item.source : stat?.isFile() && sameFile(stat, item)
    if (ours) fs.unlinkSync(file)
  }
  fs.rmSync(list, { force: true })
}

/** Puts `source` at `target`: as a link where the system allows one, which takes no space, or else as a copy. */
export function placeFile(source: string, target: string, link = fs.symlinkSync, hardLink = fs.linkSync): void {
  // Windows allows symbolic links only to administrators and developers, and hard links only within a drive.
  for (const make of [link, hardLink]) {
    try {
      make(source, target)
      return
    } catch {
      // The next way.
    }
  }
  fs.cpSync(source, target, { preserveTimestamps: true })
}

/**
 * Puts the pack's game files in the engine folder's cstrike, where every engine version looks. The server's own files
 * there win over the pack's, so it runs after they are written, and removePack before.
 */
export function placePack(root: string, pack: string | null): void {
  if (!pack) return
  const from = path.join(pack, PACK_FILES)
  const game = path.join(root, 'cstrike')
  const files: Placed[] = fs
    .readdirSync(from, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => {
      const source = path.join(entry.parentPath, entry.name)
      const { size, mtimeMs } = fs.statSync(source)
      return { path: path.relative(from, source).split(path.sep).join('/'), source, size, mtimeMs }
    })
    .filter(({ path: name }) => !fs.lstatSync(path.join(game, name), { throwIfNoEntry: false }))
  // Listed first, so a launch that stops halfway still knows which files to take out.
  fs.writeFileSync(path.join(game, PLACED_LIST), JSON.stringify(files))
  for (const { path: name, source } of files) {
    const target = path.join(game, name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    placeFile(source, target)
  }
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
