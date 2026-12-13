import fs from 'node:fs'
import path from 'node:path'
import { moduleFile } from './libraries.ts'

// Zombie Plague 5.0.8, as native/zombie.py lays it out in the bundle: an amxmodx folder (plugins, their list,
// configs and language files) that merges into the server's, and a cstrike folder of models, sounds and a sprite.
export const folder = 'zombie_plague'
export const modules = ['fun', 'fakemeta', 'hamsandwich', 'cstrike']
// AMX Mod X loads every configs/plugins-*.ini after plugins.ini.
export const list = 'amxmodx/configs/plugins-zombie_plague.ini'
const files = [
  'amxmodx/configs/zombieplague.cfg',
  'amxmodx/configs/zombieplague.ini',
  'amxmodx/data/lang/zombie_plague.txt',
  'amxmodx/data/lang/zombie_plague50.txt',
  'cstrike/models/player/zombie_source/zombie_source.mdl'
]

/** The plugin files a plugins.ini-style list enables: the first word of each line, without comments. */
export function listed(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map(line => line.replace(/;.*/, '').trim().split(/\s+/)[0] ?? '')
    .filter(Boolean)
}

/** Files the bundle must hold to run Zombie Plague, relative to the bundle. Lists every plugin its list enables. */
export function required(bundle: string): string[] {
  const file = path.join(bundle, folder, list)
  const plugins = fs.existsSync(file) ? listed(fs.readFileSync(file, 'utf8')) : []
  return [list, ...files, ...plugins.map(name => 'amxmodx/plugins/' + name)]
    .map(name => folder + '/' + name)
    .concat(modules.map(moduleFile))
}

/** Copies Zombie Plague into a server's engine root. Earlier copies are overwritten, so its configs reset each launch. */
export function install(root: string, bundle: string): void {
  fs.cpSync(path.join(bundle, folder, 'amxmodx'), path.join(root, 'cstrike/addons/amxmodx'), { recursive: true })
  fs.cpSync(path.join(bundle, folder, 'cstrike'), path.join(root, 'cstrike'), { recursive: true })
}
