import fs from 'node:fs'
import path from 'node:path'
import { MARKER } from '../games/cs16/addons.ts'
import { adminsFile, dataDir, playersFile } from '../games/cs16/admins.ts'

// Frag16 Server was called Outpost, and some files it keeps between runs had that name. They move to their new names
// once, so a server set up before the rename keeps its engine, game data, admins, invite codes and bans.

/** Outpost's name for the desktop app's user data folder, beside this app's in the system's app data folder. */
export const LEGACY_USER_DATA = 'Outpost'

function move(from: string, to: string): boolean {
  if (!fs.existsSync(from) || fs.existsSync(to)) return false
  fs.renameSync(from, to)
  return true
}

/** Gives the files in an engine folder that had Outpost's name their new names. Returns the new paths it moved to. */
export function renameLegacyFiles(root: string): string[] {
  const addons = path.join(root, 'cstrike', 'addons')
  const pairs: [string, string][] = [
    [path.join(addons, '.outpost'), path.join(addons, MARKER)],
    [path.join(dataDir(root), 'outpost_admins.ini'), path.join(dataDir(root), adminsFile)],
    [path.join(dataDir(root), 'outpost_players.ini'), path.join(dataDir(root), playersFile)]
  ]
  return pairs.filter(([from, to]) => move(from, to)).map(([, to]) => to)
}

/**
 * Outpost's user data folder, for an app that runs with its default one (named after the app, in the system's app data
 * folder). Undefined for any other, such as a profile given with --user-data-dir: a test's profile never takes the
 * real one's files.
 */
export function legacyUserData(appData: string, userData: string, name: string): string | undefined {
  return path.resolve(userData) === path.resolve(appData, name) ? path.join(appData, LEGACY_USER_DATA) : undefined
}

/**
 * Moves the desktop app's engine folder and settings out of Outpost's user data folder into this app's, where this one
 * has none yet. Returns the names it moved.
 */
export function moveLegacyUserData(legacy: string, userData: string): string[] {
  const names = ['engine-v1', 'server.json'].filter(name => fs.existsSync(path.join(legacy, name)))
  if (names.length) fs.mkdirSync(userData, { recursive: true })
  return names.filter(name => move(path.join(legacy, name), path.join(userData, name)))
}
