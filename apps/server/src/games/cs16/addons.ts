import fs from 'node:fs'
import path from 'node:path'

/** The file that marks an engine's addons folder as Frag16 Server's. */
export const MARKER = '.frag16'

/**
 * The engine's cstrike/addons folder, where Frag16 Server installs Metamod, AMX Mod X and YaPB. Made and marked as
 * Frag16 Server's when missing. Each server owns its engine root, so nothing is written into the shared game data. A
 * folder Frag16 Server didn't make is refused, so its files are never overwritten.
 */
export function managedAddons(root: string): string {
  const addons = path.join(root, 'cstrike', 'addons')
  const marker = path.join(addons, MARKER)
  if (!fs.existsSync(addons)) {
    fs.mkdirSync(addons)
    fs.writeFileSync(marker, 'Frag16 Server manages plugin files in this folder.\n')
  } else if (!fs.existsSync(marker)) {
    throw Error('Found an unmanaged addons folder. Move it out of the engine folder before starting the server.')
  }
  return addons
}
