import fs from 'node:fs'
import path from 'node:path'

/**
 * The engine's cstrike/addons folder, where Outpost installs Metamod, AMX Mod X and YaPB. Made and marked as Outpost's
 * when missing. Each server owns its engine root, so nothing is written into the shared game data. A folder Outpost
 * didn't make is refused, so its files are never overwritten.
 */
export function managedAddons(root: string): string {
  const addons = path.join(root, 'cstrike', 'addons')
  const marker = path.join(addons, '.outpost')
  if (!fs.existsSync(addons)) {
    fs.mkdirSync(addons)
    fs.writeFileSync(marker, 'Outpost manages plugin files in this folder.\n')
  } else if (!fs.existsSync(marker)) {
    throw Error('Found an unmanaged addons folder. Move it out of the engine folder before starting the server.')
  }
  return addons
}
