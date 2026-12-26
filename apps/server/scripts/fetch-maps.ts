// Fetches Frag16's map pack (github.com/TautvydasDerzinskas/frag16-maps): the release this build pins, checked by size
// and SHA-256, unpacked into build/map-pack for the desktop apps (predist), or into the folder given, for the Docker
// image. A folder that already holds the pinned pack is left as it is, so a build fetches it once.
//   node scripts/fetch-maps.ts [folder]
import fs from 'node:fs'
import path from 'node:path'
import { ALL_PACK_MAPS } from '../../../packages/protocol/src/maps.ts'
import { backupUrl, downloadFirst, packFolder } from '../src/main/backup.ts'
import { PACK_STAMP } from '../src/main/client-files.ts'
import { PACK_FILES, PACK_FOLDER } from '../src/games/cs16/map-pack.ts'
import { checkArchive, MAP_PACK, type PackRelease, unpack } from '../src/main/pack-archive.ts'
import { isEntry } from './entry.ts'

export { checkArchive, MAP_PACK, type PackRelease, PACK_STAMP }

/** Where predist puts the pack, and the desktop apps' build takes it from (package.json's extraResources). */
export const BUILD_FOLDER = path.join(import.meta.dirname, '..', 'build', PACK_FOLDER)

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
 * Puts the release's pack in `folder`, from `archive` (the archive's bytes) or else from its URL or the backup. It
 * unpacks beside the folder and takes its place only when whole, so a failed fetch leaves the folder as it was.
 */
export async function fetchPack(
  folder: string,
  release: PackRelease = MAP_PACK,
  archive?: Uint8Array,
  maps?: readonly string[]
): Promise<void> {
  if (hasPack(folder, release, maps)) return
  const name = path.posix.basename(release.url)
  const urls = [release.url, backupUrl(packFolder(release.version), name)]
  const data = archive ?? (await downloadFirst(name, urls, bytes => checkArchive(bytes, release)))
  if (archive) checkArchive(archive, release)
  const target = path.resolve(folder)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const work = fs.mkdtempSync(target + '.part-')
  try {
    const file = path.join(work, 'pack.tar.gz')
    fs.writeFileSync(file, data)
    const unpacked = path.join(work, 'pack')
    await unpack(file, unpacked, release)
    const missing = missingMaps(unpacked, maps)
    if (missing.length) throw Error(`The map pack ${release.version} lacks ${missing.join(', ')}.`)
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
