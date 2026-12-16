// Map downloads for players' game clients: the files a map needs that a player lacks, over HTTP on the shared TCP
// port (game-port.ts), which the server names as its sv_downloadurl. The engine's own download runs at about 35 KB/s
// and holds up the server on a large file; over HTTP a map's files take seconds. A client that can't reach the address
// downloads from the server as before. Only files a game client loads are sent, from the server's own game folder or
// Frag16's map pack, the way the engine finds them: never Valve's game data, the server's settings or plugin code.
import { servicePath } from '../../../../packages/protocol/src/webPlay.ts'
import fs from 'node:fs'
import path from 'node:path'
import type { Settings } from '../shared/types.ts'

/** The folders a game client keeps downloaded files in. Texture WADs sit at the top, beside them. */
export const CLIENT_DIRS = new Set(['maps', 'models', 'sound', 'sprites', 'gfx', 'overviews', 'resource'])
/** The file types a game client loads. */
const CLIENT_TYPES = /\.(bsp|res|txt|wad|mdl|spr|wav|mp3|tga|bmp)$/i
/**
 * One part of a path a client asks for: no separators, no parent or current folder, nothing a file system reads as
 * more than a name, nothing unprintable.
 */
// oxlint-disable-next-line no-control-regex -- it refuses control characters
const SEGMENT = /^(?!\.{1,2}$)[^/\\\0-\x1f:*?"<>|]{1,64}$/

/**
 * A request's path (as the URL has it, still encoded) as the parts of a game path a client may download, or undefined
 * for anything else: another folder or type, a parent folder, a path that doesn't decode.
 */
export function clientPath(pathname: string): string[] | undefined {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return undefined
  }
  const parts = decoded.replace(/^\/+/, '').split('/')
  if (parts.length > 8 || !parts.every(part => SEGMENT.test(part)) || !CLIENT_TYPES.test(decoded)) return undefined
  const top = parts[0]?.toLowerCase() ?? ''
  const allowed = parts.length === 1 ? top.endsWith('.wad') : CLIENT_DIRS.has(top)
  return allowed ? parts : undefined
}

/** `parts` under `root`, matching each part's case the way the engine does, when it is a file inside `root`. */
function findIn(root: string, parts: readonly string[]): string | undefined {
  let at = root
  for (const part of parts) {
    const exact = path.join(at, part)
    if (fs.existsSync(exact)) {
      at = exact
      continue
    }
    let names: string[]
    try {
      names = fs.readdirSync(at)
    } catch {
      return undefined
    }
    const name = names.find(entry => entry.toLowerCase() === part.toLowerCase())
    if (!name) return undefined
    at = path.join(at, name)
  }
  try {
    // A link inside the folder that leads out of it isn't followed.
    const real = fs.realpathSync(at)
    const base = fs.realpathSync(root)
    return real.startsWith(base + path.sep) && fs.statSync(real).isFile() ? real : undefined
  } catch {
    return undefined
  }
}

/**
 * Finds the file behind a download request in `roots`, game folders laid out as cstrike/, in the order the engine
 * searches them: the server's own folder, then the map pack.
 */
export function createDownloads(roots: readonly string[]): (pathname: string) => string | undefined {
  return pathname => {
    const parts = clientPath(pathname)
    if (!parts) return undefined
    for (const root of roots) {
      const file = findIn(root, parts)
      if (file) return file
    }
    return undefined
  }
}

/**
 * Where players' games download from (sv_downloadurl), or '' to leave it to the engine: 127.0.0.1 for a server only
 * this computer reaches; otherwise the address the host names, or a listed server's public address once frag16.com
 * has told it, or a LAN server's address on the network.
 */
export function downloadUrl(
  settings: Pick<Settings, 'lan' | 'listed' | 'port'>,
  addresses: { public?: string; lan?: string; host?: string; servicePort?: number }
): string {
  const address = !settings.lan ? '127.0.0.1' : addresses.host || (settings.listed ? addresses.public : addresses.lan)
  const { servicePort } = addresses
  return address
    ? `http://${address}:${servicePort ?? settings.port}${servicePort ? servicePath(settings.port) : '/'}`
    : ''
}

/** A download URL the server can set: http or https, with no character the console would read as more. */
export function validDownloadUrl(url: string): boolean {
  return /^https?:\/\/[^\s"';\\]+\/$/.test(url) && url.length <= 200
}
