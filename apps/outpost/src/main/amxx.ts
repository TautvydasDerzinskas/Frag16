import fs from 'node:fs'
import path from 'node:path'
import type { AmxxSettings, Plugin } from '../shared/types.ts'

// IDs double as filenames. Only plugins built with this runtime can be selected.
export const supported = process.platform === 'darwin' && process.arch === 'arm64'
export const catalog: Plugin[] = [
  { id: 'ultimate_sounds', name: 'Ultimate Sounds', required: true,
    description: 'Announce round starts, streaks and the last player.' },
  { id: 'statsx', name: 'StatsX', required: true,
    description: 'Round totals and team scores. Try /rank or /top15.' },
  { id: 'zombie_plague', name: 'Zombie Plague', tier: 1, description: 'Start each round with one zombie.' },
  { id: 'war3ft', name: 'Warcraft 3 Frozen Throne', tier: 1,
    description: 'Choose a race, earn XP and unlock skills. Type /war3menu in chat.' },
  { id: 'welcome', name: 'Welcome message', description: 'Greet players in chat when they join.' },
  { id: 'serverinfo', name: 'Server info', description: 'Show the map and player count with /server in chat.' }
]

const modes = catalog.filter(plugin => plugin.tier === 1).map(plugin => plugin.id)
const war3Modules = ['engine', 'fun']
const war3Configs = ['war3FT.cfg', 'disable/item_gloves.cfg', 'disable/skill_orc_nade.cfg']
export const required = catalog.filter(plugin => plugin.required).map(plugin => plugin.id)
// Gamedata the core and its modules read, under amxmodx/data in both the bundle and the server. The whole folder is
// installed. These files must be in it. Its offsets fit one ReGameDLL revision, which regamedll.txt names.
export const gamedata = ['gamedata/common.games/master.games.txt',
  'gamedata/common.games/virtual.games/cstrike/offsets-common.txt',
  'gamedata/common.games/entities.games/cstrike/offsets-cbaseplayer.txt']
export const gameLibrary = 'cstrike/dlls/cs_arm64.dylib'
export const sounds = ['godlike9', 'headshot9', 'holyshit', 'humiliation', 'killingspree', 'ludacrisskill',
  'maytheforce9', 'megakill9', 'monsterkill9', 'multikill9', 'oneandonly9', 'prepare', 'rampage9',
  'ultrakill9', 'wickedsick'].map(name => name + '.wav')

/** Checks AMX Mod X settings from disk or IPC and normalises them: required plugins are always on. */
export function validateAmxx(input: unknown = { enabled: false, plugins: [] }): AmxxSettings {
  const value = input as Partial<AmxxSettings> | null
  if (typeof value?.enabled !== 'boolean' || !Array.isArray(value.plugins) || value.plugins.some(id => typeof id !== 'string') ||
      value.plugins.length > catalog.length || new Set(value.plugins).size !== value.plugins.length ||
      value.plugins.some(id => !catalog.some(plugin => plugin.id === id))) {
    throw Error('Invalid AMX Mod X settings.')
  }
  const chosen: string[] = value.plugins
  if (modes.filter(id => chosen.includes(id)).length > 1) {
    throw Error('Choose only one gameplay mode per server.')
  }
  // Normalize old profiles, IPC submissions and launch plans identically.
  // Required entries cannot be removed by editing the JSON or disabling the core.
  const enabled = supported || value.enabled
  const plugins = catalog.filter(p => (enabled && p.required) || chosen.includes(p.id)).map(p => p.id)
  return { enabled, plugins }
}

// War3FT's files are checked only when a server selects it, so a bundle built
// without War3FT still runs every other plugin.
export function available(bundle: string | null, plugins: readonly string[] = []): boolean {
  const war3 = plugins.includes('war3ft')
  return !!bundle && ['metamod.dylib', 'amxmodx.dylib',
    ...catalog.filter(p => p.id !== 'war3ft' || war3).map(p => p.id + '.amxx'),
    'csx_amxx.dylib', 'csstats.amxx', 'statsx.txt', ...gamedata, 'regamedll.txt',
    ...(war3 ? ['war3FT.txt', 'wc3.css', ...war3Modules.map(name => name + '_amxx.dylib'),
      ...war3Configs.map(file => 'war3ft/' + file)] : []),
    'source/ultimate_sounds.txt', ...sounds.map(file => 'source/sounds/' + file)]
    .every(file => fs.statSync(path.join(bundle, file), { throwIfNoEntry: false })?.isFile())
}

/** The ReGameDLL commit a game library names in its "Build from" line, or null when it names none. */
export function gameRevision(library: string): string | null {
  const contents = fs.readFileSync(library, 'latin1')
  return /ReGameDLL_CS\/commit\/([0-9a-f]{7,40})\b/.exec(contents)?.[1] ?? null
}

/** Whether the server's game library was built from the ReGameDLL revision the bundle's gamedata was measured for. */
export function gamedataFits(root: string, bundle: string): boolean {
  const library = path.join(root, gameLibrary)
  if (!fs.existsSync(library)) return false
  const revision = gameRevision(library)
  const measured = fs.readFileSync(path.join(bundle, 'regamedll.txt'), 'utf8').trim()
  return !!revision && measured.startsWith(revision)
}

export function prepare(root: string, bundle: string | null, settings: unknown): string[] {
  const { enabled, plugins } = validateAmxx(settings)
  if (!enabled) return []
  if (!bundle || !available(bundle)) throw Error('Required AMX Mod X files are missing. Reinstall Outpost or run npm run build:amxx.')
  if (!available(bundle, plugins)) throw Error('War3FT is not in this build yet. Turn it off, or run npm run build:amxx.')

  // Each server owns its engine root. Never write into the shared game data.
  const addons = path.join(root, 'cstrike', 'addons')
  const marker = path.join(addons, '.outpost')
  if (!fs.existsSync(addons)) {
    fs.mkdirSync(addons)
    fs.writeFileSync(marker, 'Outpost manages plugin files in this folder.\n')
  } else if (!fs.existsSync(marker)) {
    throw Error('Found an unmanaged addons folder. Move it out of the engine folder before enabling AMX Mod X.')
  }
  for (const dir of ['metamod/dlls', 'amxmodx/dlls', 'amxmodx/configs', 'amxmodx/modules',
    'amxmodx/plugins', 'amxmodx/logs', 'amxmodx/data/lang']) {
    fs.mkdirSync(path.join(addons, dir), { recursive: true })
  }
  const write = (file: string, contents: string) => fs.writeFileSync(path.join(addons, file), contents + '\n')
  const copy = (file: string, folder: string) => fs.copyFileSync(path.join(bundle, file), path.join(addons, folder, file))
  copy('metamod.dylib', 'metamod/dlls')
  copy('amxmodx.dylib', 'amxmodx/dlls')
  copy('csx_amxx.dylib', 'amxmodx/modules')
  copy('csstats.amxx', 'amxmodx/data')
  copy('statsx.txt', 'amxmodx/data/lang')
  // Replace the folder, so files a newer bundle no longer ships do not linger. Offsets measured for another game
  // library would read the wrong fields, so without a match modules find no gamedata and report it.
  fs.rmSync(path.join(addons, 'amxmodx/data/gamedata'), { recursive: true, force: true })
  if (gamedataFits(root, bundle)) {
    fs.cpSync(path.join(bundle, 'gamedata'), path.join(addons, 'amxmodx/data/gamedata'), { recursive: true })
  }
  copyLanguageAndSounds(root, bundle)
  write('metamod/config.ini', 'gamedll dlls/cs_arm64.dylib')
  write('metamod/plugins.ini', 'mac addons/amxmodx/dlls/amxmodx.dylib')
  // 65536 disables the upstream bytecode optimizer on this interpreter.
  write('amxmodx/configs/core.ini', ['optimizer 65536',
    'csstats addons/amxmodx/data/csstats.dat',
    'csstats_score addons/amxmodx/data/csstats.amxx'].join('\n'))
  const modules = ['csx']
  if (plugins.includes('war3ft')) {
    modules.push(...war3Modules)
    for (const name of war3Modules) copy(name + '_amxx.dylib', 'amxmodx/modules')
    copy('war3FT.txt', 'amxmodx/data/lang')
    fs.copyFileSync(path.join(bundle, 'wc3.css'), path.join(root, 'cstrike/wc3.css'))
    const target = path.join(addons, 'amxmodx/configs/war3ft')
    fs.mkdirSync(path.join(target, 'disable'), { recursive: true })
    for (const file of war3Configs) {
      fs.copyFileSync(path.join(bundle, 'war3ft', file), path.join(target, file))
    }
  }
  write('amxmodx/configs/modules.ini', modules.join('\n'))
  // Identify players by name on servers without Steam IDs.
  write('amxmodx/configs/amxx.cfg', 'csstats_rank 0')
  const files = plugins.map(id => id + '.amxx')
  for (const file of files) copy(file, 'amxmodx/plugins')
  write('amxmodx/configs/plugins.ini', files.join('\n'))
  return ['-dll', 'addons/metamod/dlls/metamod.dylib']
}

function copyLanguageAndSounds(root: string, bundle: string): void {
  const game = path.join(root, 'cstrike')
  const target = path.join(game, 'sound/outpost')
  fs.mkdirSync(target, { recursive: true })
  for (const file of sounds) {
    fs.copyFileSync(path.join(bundle, 'source/sounds', file), path.join(target, file))
  }
  fs.copyFileSync(path.join(bundle, 'source/ultimate_sounds.txt'),
    path.join(game, 'addons/amxmodx/data/lang/ultimate_sounds.txt'))
}

