// Copies the part of Valve's game data that a dedicated server reads into another folder: each game's info and
// config files, gfx.wad and decals.wad, events, models, sprites and the maps asked for. YaPB needs decals.wad: its
// spray logos come from it, and with none found it aborts the server. CI caches this subset (about 100 MB)
// instead of the whole download from Steam (about 800 MB). Sounds, textures, menus and other maps stay behind.
//   node scripts/trim-game-data.ts <from> <to> [map…]     (maps default to de_dust2)
import fs from 'node:fs'
import path from 'node:path'
import { isEntry } from './entry.ts'

const folders = ['events', 'models', 'sprites']
const wads = ['gfx.wad', 'decals.wad']

/** Whether a server needs this file, given as a path relative to the game data folder (valve/…, cstrike/…). */
export function keep(file: string, maps: readonly string[]): boolean {
  const [game, ...rest] = file.split(/[\\/]/)
  if ((game !== 'valve' && game !== 'cstrike') || !rest.length) return false
  const [first = '', second] = rest
  if (rest.length === 1) return !first.endsWith('.wad') || wads.includes(first)
  if (first === 'maps') return rest.length === 2 && maps.some(map => second === map + '.bsp')
  return folders.includes(first)
}

/** Copies the files `keep` accepts from `from` to `to`, keeping their paths. Returns how many it copied. */
export function trim(from: string, to: string, maps: readonly string[]): number {
  let count = 0
  for (const file of fs.readdirSync(from, { recursive: true, encoding: 'utf8' })) {
    const source = path.join(from, file)
    if (!keep(file, maps) || !fs.statSync(source).isFile()) continue
    fs.mkdirSync(path.dirname(path.join(to, file)), { recursive: true })
    fs.copyFileSync(source, path.join(to, file))
    count++
  }
  return count
}

if (isEntry(import.meta.url)) {
  const [from, to, ...maps] = process.argv.slice(2)
  if (!from || !to) throw Error('Usage: node scripts/trim-game-data.ts <from> <to> [map…]')
  console.log(`Copied ${trim(from, to, maps.length ? maps : ['de_dust2'])} files to ${to}.`)
}
