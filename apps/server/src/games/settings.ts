// The settings every game's server has (CommonSettings), checked. Each game's own check (games/<id>/config.ts) calls
// this with the maps it offers, then checks its own part. Main-process code: pages don't import it.
import path from 'node:path'
import type { CommonSettings, PoolEntry } from '../shared/types.ts'

/**
 * The common part of settings from disk or a page (untrusted), as a clean copy, for a game that knows the maps
 * `allowed`. The game adds itself (`game`) and its own settings.
 */
export function commonSettings(
  data: Record<string, unknown>,
  allowed: readonly string[]
): Omit<CommonSettings, 'game'> {
  const { name, map, slots, port, lan, folder, rotate, pool } = data
  // Game consoles interpret command separators even when spawn() bypasses the shell.
  if (
    typeof name !== 'string' ||
    !/^[\p{L}\p{N}][\p{L}\p{N} ._()![\]-]{0,47}$/u.test(name.trim()) ||
    name.includes('--') ||
    name.includes(' -') ||
    Buffer.byteLength(name) > 63
  ) {
    throw Error('Use a short name starting with a letter or number. Avoid command punctuation.')
  }
  if (typeof map !== 'string' || !allowed.includes(map)) throw Error('Select a supported map.')
  if (typeof slots !== 'number' || !Number.isInteger(slots) || slots < 2 || slots > 32)
    throw Error('Choose 2 to 32 players.')
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error('Choose a UDP port from 1024 to 65535.')
  if (typeof lan !== 'boolean') throw Error('Invalid network setting.')
  // Profiles saved before listing existed aren't listed.
  const listed = data.listed ?? false
  if (typeof listed !== 'boolean' || (listed && !lan)) throw Error('Invalid network setting.')
  if (typeof folder !== 'string' || (folder && !path.isAbsolute(folder))) throw Error('Invalid game folder.')
  if (
    typeof rotate !== 'boolean' ||
    !Array.isArray(pool) ||
    pool.length > allowed.length ||
    (rotate && pool.length < 2)
  )
    throw Error('Add at least two maps for automatic rotation.')
  const seen = new Set()
  const rotation = (pool as Partial<PoolEntry>[]).map(entry => {
    if (typeof entry?.map !== 'string' || !allowed.includes(entry.map) || seen.has(entry.map))
      throw Error('Choose a unique map for each row.')
    seen.add(entry.map)
    if (
      typeof entry.minutes !== 'number' ||
      !Number.isInteger(entry.minutes) ||
      entry.minutes < 1 ||
      entry.minutes > 180
    ) {
      throw Error('Map times must be 1 to 180 minutes.')
    }
    return { map: entry.map, minutes: entry.minutes }
  })
  return { name: name.trim(), map, slots, port, lan, listed, folder, rotate, pool: rotation }
}
