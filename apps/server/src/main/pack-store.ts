// One pack per Docker volume or desktop profile. Each running engine keeps its original folder until it stops.
// Publishing a new folder takes one rename of a small pointer file, even on Windows.
import fs from 'node:fs'
import path from 'node:path'
import { compareVersions, releaseVersion } from '../../../../packages/protocol/src/releases.ts'
import type { MapPackStatus } from '../shared/types.ts'
import { packStamp } from './client-files.ts'
import { PACK_FILES, PACK_GRAPHS, packAt, packMaps } from '../games/cs16/map-pack.ts'
import { MAP_PACK, unpack } from './pack-archive.ts'
import { downloadPack, latestPack } from './pack-download.ts'
import { CHECK_HOURS } from './updates.ts'

type Installed = { folder: string; version: string }
const generation = /^pack-[a-zA-Z0-9]{6}$/

function read(file: string): Installed | undefined {
  try {
    const { name, version } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    if (
      typeof name !== 'string' ||
      !generation.test(name) ||
      typeof version !== 'string' ||
      releaseVersion(version) !== version
    )
      return
    const folder = packAt(path.join(path.dirname(file), name, 'files'))
    if (folder && packStamp(folder)) return { folder, version }
  } catch {
    // No refresh yet, or a damaged pointer. The bundled copy still works.
  }
}

/** Copy only missing regular files. Maps no longer shipped keep their textures, sounds and bot graphs too. */
async function keepOlder(from: string, to: string): Promise<void> {
  for (const dir of [PACK_FILES, PACK_GRAPHS]) {
    const source = path.join(from, dir)
    if (!fs.existsSync(source)) continue
    await fs.promises.cp(source, path.join(to, dir), {
      recursive: true,
      force: false,
      filter: async file => {
        const stat = await fs.promises.lstat(file)
        return stat.isDirectory() || stat.isFile()
      }
    })
  }
}

export type PackStore = ReturnType<typeof createPackStore>

export function createPackStore(
  data: string,
  bundled: string | null,
  fetcher: typeof fetch | undefined,
  changed: () => void
) {
  const root = path.resolve(data, 'map-packs')
  const pointer = path.join(root, 'current.json')
  let installed = read(pointer)
  const bundledVersion = packStamp(bundled) === MAP_PACK.sha256 ? MAP_PACK.version : null
  const mounted = new Map<string | null, number>()
  const abort = new AbortController()
  let latest: string | undefined
  let running: Promise<void> | undefined
  let timer: NodeJS.Timeout | undefined
  const current = () => installed?.folder ?? bundled
  const version = () => installed?.version ?? bundledVersion

  const cleanups = new Set<Promise<void>>()
  function discard(folder: string) {
    if (folder === bundled || folder === current() || mounted.has(folder)) return
    const work = path.dirname(folder)
    if (path.dirname(work) !== root || !generation.test(path.basename(work))) return
    const cleanup = fs.promises
      .rm(work, { recursive: true, force: true })
      .catch(error => console.warn('Could not remove the previous map pack.', error))
      .finally(() => cleanups.delete(cleanup))
    cleanups.add(cleanup)
  }

  function publish(folder: string, version: string) {
    const previous = installed
    const name = path.basename(path.dirname(folder))
    fs.writeFileSync(pointer + '.tmp', JSON.stringify({ name, version }))
    fs.renameSync(pointer + '.tmp', pointer)
    installed = { folder, version }
    if (previous) discard(previous.folder)
  }

  // A newer app/image can itself carry a newer pack. Keep previously downloaded maps on that upgrade.
  if (installed && bundled && bundledVersion && compareVersions(bundledVersion, installed.version) > 0) {
    let work: string | undefined
    try {
      work = fs.mkdtempSync(path.join(root, 'pack-'))
      const folder = path.join(work, 'files')
      fs.cpSync(bundled, folder, { recursive: true })
      fs.cpSync(installed.folder, folder, {
        recursive: true,
        force: false,
        filter: file => !fs.lstatSync(file).isSymbolicLink()
      })
      publish(folder, bundledVersion)
    } catch (error) {
      if (work) fs.rmSync(work, { recursive: true, force: true })
      console.warn('Could not update the saved map pack from the bundled copy.', error)
    }
  }

  async function check() {
    if (!fetcher || running) return
    try {
      const release = await latestPack(fetcher, abort.signal)
      if (!abort.signal.aborted && !running) {
        latest = release.version
        changed()
      }
    } catch {
      // An offline check never prevents a manual retry.
    }
  }

  async function install() {
    if (!fetcher) throw Error('Map downloads are unavailable.')
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(15 * 60_000)])
    const release = await latestPack(fetcher, signal)
    latest = release.version
    const before = current()
    const old = version()
    if (old && compareVersions(release.version, old) < 0)
      throw Error('The installed map pack is newer than the latest release.')
    fs.mkdirSync(root, { recursive: true })
    const work = fs.mkdtempSync(path.join(root, 'pack-'))
    const archive = path.join(work, 'maps.tar.gz')
    const folder = path.join(work, 'files')
    try {
      await downloadPack(fetcher, release, archive, signal)
      await unpack(archive, folder, release, signal)
      await fs.promises.unlink(archive)
      const entries = await fs.promises.readdir(folder, { recursive: true, withFileTypes: true })
      if (entries.some(entry => !entry.isFile() && !entry.isDirectory()) || !packMaps(folder).length)
        throw Error('The downloaded map pack is invalid.')
      if (before) await keepOlder(before, folder)
      signal.throwIfAborted()
      publish(folder, release.version)
    } catch (error) {
      await fs.promises.rm(work, { recursive: true, force: true })
      throw error
    }
  }

  return {
    current,
    view(folder?: string | null): MapPackStatus {
      const own = version()
      return {
        version: own,
        available: latest && (!own || compareVersions(latest, own) > 0) ? latest : null,
        downloading: !!running,
        pending: folder === undefined ? [...mounted.keys()].some(key => key !== current()) : folder !== current()
      }
    },
    mount() {
      const folder = current()
      mounted.set(folder, (mounted.get(folder) ?? 0) + 1)
      return folder
    },
    release(folder: string | null) {
      const count = mounted.get(folder) ?? 0
      if (count > 1) mounted.set(folder, count - 1)
      else mounted.delete(folder)
      if (folder !== current()) {
        if (folder) discard(folder)
        if (!abort.signal.aborted) changed()
      }
    },
    start() {
      if (!fetcher) return
      void check()
      timer = setInterval(() => void check(), CHECK_HOURS * 3600000)
      timer.unref()
    },
    refresh() {
      if (abort.signal.aborted) return Promise.reject(Error('Frag16 Server is stopping.'))
      if (!running) {
        running = install().finally(() => {
          running = undefined
          if (!abort.signal.aborted) changed()
        })
        changed()
      }
      return running
    },
    async close() {
      clearInterval(timer)
      abort.abort()
      await running?.catch(() => {})
      await Promise.all(cleanups)
    }
  }
}
