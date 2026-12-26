import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { PoolEntry, Settings } from '../shared/types.ts'
import { defaultBots, defaultRules } from '../shared/game.ts'
import { ALL_MAPS, fitMaps, startingMaps } from '../shared/maps.ts'
import { gameOfMode, GAMES, isGameId } from '../shared/games.ts'
import { type GameMode, withMode } from '../shared/modes.ts'
import { validateAmxx } from './amxx.ts'
import { extraMaps } from './map-pack.ts'
import { validateBots } from '../games/cs16/bots.ts'
import { validateRules } from '../games/cs16/rules.ts'

/** A new server's settings, running `mode` on the first of the maps it offers. */
export function defaults(mode: GameMode = 'classic'): Settings {
  const plain = validateAmxx()
  const amxx = validateAmxx({ ...plain, plugins: withMode(plain.plugins, mode) })
  const game = gameOfMode(mode)
  return {
    game: game.id,
    name: 'My CS 1.6 Server',
    ...startingMaps(mode),
    slots: game.slots,
    port: game.port,
    lan: false,
    listed: false,
    folder: '',
    rotate: false,
    amxx,
    rules: defaultRules(),
    bots: defaultBots(),
    localAdmin: true
  }
}

/**
 * Checks settings from disk or IPC (untrusted) and returns a clean copy, with a map and rotation its game mode offers
 * (fitMaps): a mode change takes the server off the other mode's maps.
 */
export function validate(input: unknown, pack: string | null = null): Settings {
  const extra = extraMaps(pack)
  const allowed = [...ALL_MAPS, ...extra]
  const data = (input ?? {}) as Record<string, unknown>
  const { name, map, slots, port, lan, folder, rotate, pool } = data
  // Profiles saved before Frag16 Server had a choice of games run Counter-Strike.
  const game = data.game ?? GAMES.cs16.id
  if (!isGameId(game)) throw Error('Choose a game this version of Frag16 Server runs.')
  // GoldSrc interprets command separators even when spawn() bypasses the shell.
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
  // New servers start with it on (defaults). Profiles saved before this setting existed keep it off: an update must not
  // make admins of players who reach the server through a tunnel on this computer.
  const localAdmin = data.localAdmin ?? false
  if (typeof localAdmin !== 'boolean') throw Error('Invalid admin setting.')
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
  return fitMaps(
    {
      game,
      name: name.trim(),
      map,
      slots,
      port,
      lan,
      listed,
      folder,
      rotate,
      pool: rotation,
      amxx: validateAmxx(data.amxx),
      rules: validateRules(data.rules),
      bots: validateBots(data.bots, slots),
      localAdmin
    },
    extra
  )
}

export function saveSettings(file: string, data: unknown, pack: string | null = null): Settings {
  const settings = validate(data, pack)
  fs.writeFileSync(file + '.tmp', JSON.stringify(settings, null, 2), { mode: 0o600 })
  fs.renameSync(file + '.tmp', file)
  return settings
}

export function lanAddress(): string | undefined {
  return Object.values(os.networkInterfaces())
    .flat()
    .find(
      item =>
        item?.family === 'IPv4' && !item.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address)
    )?.address
}
