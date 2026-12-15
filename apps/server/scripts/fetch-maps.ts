// Fetches Frag16's map pack (github.com/TautvydasDerzinskas/frag16-maps): the release this build pins, checked by size
// and SHA-256, unpacked into build/map-pack for the desktop apps (predist), or into the folder given, for the Docker
// image. A folder that already holds the pinned pack is left as it is, so a build fetches it once.
//   node scripts/fetch-maps.ts [folder]
import { execFile as execFileCallback } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { ALL_PACK_MAPS } from '../../../packages/protocol/src/maps.ts'
import { PACK_FILES, PACK_FOLDER } from '../src/main/map-pack.ts'
import { tar } from '../src/main/runtime.ts'
import { isEntry } from './entry.ts'

const execFile = promisify(execFileCallback)

/** A release of the pack: its archive, and the size and SHA-256 that archive must have. */
export type PackRelease = { version: string; url: string; size: number; sha256: string }

/** The release this build ships. A new release of the pack is a new pin here, and its maps in packages/protocol. */
export const MAP_PACK: PackRelease = {
  version: '1.2.0',
  url: 'https://github.com/TautvydasDerzinskas/frag16-maps/releases/download/v1.2.0/frag16-maps-1.2.0.tar.gz',
  size: 111_644_058,
  sha256: 'c1e6c51b3572828e43113141971292e05c8e460ffff73c25c920a54647de17fe'
}

/** In a fetched pack's folder, the SHA-256 of the archive it came from. */
export const PACK_STAMP = '.frag16-maps'

/** Where predist puts the pack, and the desktop apps' build takes it from (package.json's extraResources). */
export const BUILD_FOLDER = path.join(import.meta.dirname, '..', 'build', PACK_FOLDER)

/** Throws unless `data` is the release's archive. */
export function checkArchive(data: Uint8Array, release: PackRelease = MAP_PACK): void {
  if (data.length !== release.size)
    throw Error(`The map pack's archive is ${data.length} bytes, not the ${release.size} pinned.`)
  const digest = createHash('sha256').update(data).digest('hex')
  if (digest !== release.sha256) throw Error(`The map pack's archive has SHA-256 ${digest}, not the one pinned.`)
}

/** The maps `maps` names that the pack in `folder` lacks. */
export const missingMaps = (folder: string, maps: readonly string[] = ALL_PACK_MAPS): string[] =>
  maps.filter(map => !fs.existsSync(path.join(folder, PACK_FILES, 'maps', map + '.bsp')))

/** `folder` holds the release's pack, whole. */
export function hasPack(folder: string, release: PackRelease = MAP_PACK, maps?: readonly string[]): boolean {
  try {
    return (
      fs.readFileSync(path.join(folder, PACK_STAMP), 'utf8').trim() === release.sha256 &&
      !missingMaps(folder, maps).length
    )
  } catch {
    return false
  }
}

/**
 * Puts the release's pack in `folder`, from `archive` (the archive's bytes) or else from its URL. It unpacks beside
 * the folder and takes its place only when whole, so a failed fetch leaves the folder as it was.
 */
export async function fetchPack(
  folder: string,
  release: PackRelease = MAP_PACK,
  archive?: Uint8Array,
  maps?: readonly string[]
): Promise<void> {
  if (hasPack(folder, release, maps)) return
  let data = archive
  if (!data) {
    const response = await fetch(release.url)
    if (!response.ok) throw Error(`Fetching the map pack failed: HTTP ${response.status} from ${release.url}`)
    data = new Uint8Array(await response.arrayBuffer())
  }
  checkArchive(data, release)
  const target = path.resolve(folder)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const work = fs.mkdtempSync(target + '.part-')
  try {
    const file = path.join(work, 'pack.tar.gz')
    fs.writeFileSync(file, data)
    const unpacked = path.join(work, 'pack')
    fs.mkdirSync(unpacked)
    await execFile(tar, ['-xzf', file, '-C', unpacked], { windowsHide: true })
    const missing = missingMaps(unpacked, maps)
    if (missing.length) throw Error(`The map pack ${release.version} lacks ${missing.join(', ')}.`)
    fs.writeFileSync(path.join(unpacked, PACK_STAMP), release.sha256 + '\n')
    fs.rmSync(target, { recursive: true, force: true })
    fs.renameSync(unpacked, target)
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}

if (isEntry(import.meta.url)) {
  const folder = path.resolve(process.argv[2] ?? BUILD_FOLDER)
  if (hasPack(folder)) console.log(`The map pack ${MAP_PACK.version} is already in ${folder}.`)
  else {
    console.log(`Fetching the map pack ${MAP_PACK.version}…`)
    await fetchPack(folder)
    console.log(`The map pack ${MAP_PACK.version} is in ${folder}.`)
  }
}
