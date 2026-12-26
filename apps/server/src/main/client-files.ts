// The files a server adds to Valve's game data and Frag16's map pack for players' games: its own sounds, models,
// sprites and maps, as plugins put them in its game folder. The game port lists them with their sizes and SHA-256
// (GET /servers/<port>/frag16/files), so Frag16's game client fetches what it lacks over HTTP before it joins, rather than through
// the engine's slow download; the files themselves come from the game port as downloads (downloads.ts). Only files a
// player's game may download are listed: never Valve's game data, the server's settings or plugin code. The contract is
// `ServerFiles` in `packages/protocol/src/content.ts`; this side has no dependencies, so it keeps its own types.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { CLIENT_DIRS, clientPath } from './downloads.ts'
import { fromPack } from '../games/cs16/map-pack.ts'

export const FILES_PATH = '/frag16/files'
/** In a fetched map pack's folder, the SHA-256 of the archive it came from (scripts/fetch-maps.ts writes it). */
export const PACK_STAMP = '.frag16-maps'
/** The most files listed, as many as a play page's manifest takes. */
export const MAX_FILES = 4000
/** How long a listing answers for the server before the folder is walked again, in milliseconds. */
const FRESH_MS = 10000
/** Deeper than this, no file is one a game loads (clientPath takes eight parts). */
const MAX_DEPTH = 8

export type ClientFile = { path: string; size: number; sha256: string }

/** What GET /servers/<port>/frag16/files answers. */
export type ServerFiles = {
  version: 1
  /** The SHA-256 of the map pack's archive the server runs, or null without one. */
  pack: string | null
  /** Paths relative to cstrike/, with `/` between parts, as players' games ask the game port for them. */
  files: ClientFile[]
}

/**
 * The game paths under `root` a player's game may download, relative to it, in a stable order. The map pack's files
 * there are left out: players' games know the pack by its own hash.
 */
export function clientPaths(root: string, pack?: string | null): string[] {
  const found: string[] = []
  const isPacks = (name: string) => {
    const stat = pack && fs.statSync(path.join(root, name), { throwIfNoEntry: false })
    return !!stat && fromPack(pack, name, stat)
  }
  const walk = (dir: string, parts: string[]) => {
    if (parts.length >= MAX_DEPTH || found.length >= MAX_FILES) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const next = [...parts, entry.name]
      // A link is never followed: downloads.ts serves only files inside the folder. At the top, only the folders a
      // game downloads to are opened: addons, dlls and the rest are the server's.
      if (entry.isDirectory()) {
        if (parts.length || CLIENT_DIRS.has(entry.name.toLowerCase())) walk(path.join(dir, entry.name), next)
      } else if (
        entry.isFile() &&
        clientPath('/' + next.map(encodeURIComponent).join('/')) &&
        found.length < MAX_FILES &&
        !isPacks(next.join('/'))
      )
        found.push(next.join('/'))
    }
  }
  walk(root, [])
  return found
}

/** The pack's archive SHA-256 from its stamp, or null where there's no pack or no stamp. */
export function packStamp(pack: string | null | undefined): string | null {
  if (!pack) return null
  try {
    const stamp = fs.readFileSync(path.join(pack, PACK_STAMP), 'utf8').trim()
    return /^[0-9a-f]{64}$/.test(stamp) ? stamp : null
  } catch {
    return null
  }
}

function hashFile(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    fs.createReadStream(file)
      .on('error', reject)
      .on('data', chunk => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
  })
}

/**
 * Lists the client files in `root` (the server's own cstrike folder) for the game port. Each file's hash is kept until
 * its size or time changes, and a listing answers for a few seconds, so players joining together cost one walk.
 */
export function createClientFiles(root: string, pack: () => string | null | undefined, now = Date.now) {
  const hashes = new Map<string, { key: string; sha256: string }>()
  let last: { at: number; listing: Promise<ServerFiles> } | undefined

  async function sha256(file: string, stat: fs.Stats): Promise<string> {
    const key = `${stat.size}:${stat.mtimeMs}`
    const known = hashes.get(file)
    if (known?.key === key) return known.sha256
    const digest = await hashFile(file)
    hashes.set(file, { key, sha256: digest })
    return digest
  }

  async function list(): Promise<ServerFiles> {
    const files: ClientFile[] = []
    for (const name of clientPaths(root, pack())) {
      const file = path.join(root, ...name.split('/'))
      const stat = fs.statSync(file, { throwIfNoEntry: false })
      if (!stat?.isFile()) continue
      try {
        files.push({ path: name, size: stat.size, sha256: await sha256(file, stat) })
      } catch {
        // Gone or unreadable since the walk: a game can't download it either.
      }
    }
    return { version: 1, pack: packStamp(pack()), files }
  }

  return (): Promise<ServerFiles> => {
    if (!last || now() - last.at >= FRESH_MS) {
      const listing = list()
      last = { at: now(), listing }
      // A failed walk isn't kept: the next request walks again.
      listing.catch(() => {
        if (last?.listing === listing) last = undefined
      })
    }
    return last.listing
  }
}
