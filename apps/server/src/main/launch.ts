import fs from 'node:fs'
import path from 'node:path'
import type { SpawnOptions } from 'node:child_process'
import type { Settings } from '../shared/types.ts'
import { prepare, writeAmxxConfig } from './amxx.ts'
import { prepareBots, writeBotConfig } from './bots.ts'
import { saveSettings, validate } from './config.ts'
import { type ConsoleKind, consoleKind } from './console.ts'
import { installGraphs, linkPack, packMap, runnable } from './map-pack.ts'
import { ruleCvars } from './rules.ts'
import { build, botsInstalled, installed } from './runtime.ts'
import { inPack, mapsFor } from '../shared/maps.ts'
import { modeOf } from '../shared/modes.ts'

/**
 * How to start the server; `bots` says YaPB loads with it, so bot settings can change while it runs, and `console`
 * how its console is reached (standard streams unless given).
 */
export type Launch = {
  file: string
  args: string[]
  options: SpawnOptions & { cwd: string; env: NodeJS.ProcessEnv }
  bots?: boolean
  console?: ConsoleKind
}

/** Files that show a folder holds Half-Life's and Counter-Strike's game data. */
const gameFiles = ['valve/gfx.wad', 'cstrike/liblist.gam']
const isFile = (file: string) => !!fs.statSync(file, { throwIfNoEntry: false })?.isFile()

/** The folder holds valve and cstrike. */
export const hasGameData = (folder: string): boolean =>
  !!folder && gameFiles.every(file => isFile(path.join(folder, file)))

/** Checks the game data is in `folder`, and `map` there or, for a map of Frag16's map pack, in `pack`. */
export function checkData(folder: string, map: string, pack: string | null = null): void {
  if (!folder) throw Error('Choose a game folder in Settings.')
  const own = inPack(map) ? [] : ['cstrike/maps/' + map + '.bsp']
  for (const required of [...gameFiles, ...own]) {
    if (!isFile(path.join(folder, required))) {
      throw Error(`Missing ${required}. Choose the parent folder of valve and cstrike.`)
    }
  }
  if (inPack(map) && !packMap(pack, map)) throw Error(`${map} is in Frag16's map pack, which this build lacks.`)
}

/**
 * The engine's network cvars. A listed server sends heartbeats to Xash3D's master servers (public) and takes players
 * from any address; otherwise sv_lan turns away everyone outside private networks.
 */
export const networkCvars = (listed: boolean): string[] => [
  'sv_lan ' + (listed ? '0' : '1'),
  'public ' + (listed ? '1' : '0')
]

/**
 * How many players one address may have joining at once (still connecting or loading the map): Xash3D FWGS's
 * sv_connect_max_per_ip, 3 by default and 0 for no limit. Every play page player comes through the bridge from
 * 127.0.0.1, so at 3 a fourth friend pressing Play with the others is turned away. Half the slots lets a group join
 * together, while one address still can't fill the server with joins that never finish (the limit's purpose).
 */
export const joinLimit = (slots: number): number => Math.max(3, Math.ceil(slots / 2))

export function writeConfig(
  root: string,
  { name, rules, listed, slots }: Pick<Settings, 'name' | 'rules' | 'listed' | 'slots'>
): void {
  // Xash executes server.cfg after command-line cvars. Shadow the stock file
  // in our writable overlay so a map change also keeps these settings.
  fs.writeFileSync(
    path.join(root, 'cstrike', 'server.cfg'),
    [
      `hostname "${name}"`,
      ...networkCvars(listed),
      'sv_cheats 0',
      'sv_aim 0',
      'sv_query_rate_limit 4',
      'sv_connect_max_per_ip ' + joinLimit(slots),
      'mp_timelimit 0',
      ...ruleCvars(rules),
      ''
    ].join('\n')
  )
}

/** Rewrites the files a running server reads again on each new map, after a save. */
export function refreshConfig(root: string, settings: Settings): void {
  writeConfig(root, settings)
  if (settings.amxx.enabled) writeAmxxConfig(root, settings.rules, settings.amxx)
  if (botsInstalled(root)) writeBotConfig(root, settings.bots)
}

/**
 * Saves settings to `file`, then, while a server runs from `root`, the files it reads on the next map. Those change only
 * once the save succeeds, so a save that fails leaves the server on the settings it had.
 */
export function saveAndRefresh(file: string, root: string, next: Settings, running: boolean): Settings {
  const saved = saveSettings(file, next)
  if (running) refreshConfig(root, saved)
  return saved
}

export function checkMaps({ folder, map, rotate, pool }: Settings, pack: string | null = null): void {
  checkData(folder, map, pack)
  if (rotate) for (const entry of pool) checkData(folder, entry.map, pack)
}

/** The engine's program in an engine folder, and the environment it needs to find its libraries on this OS. */
export function engineProcess(root: string): { file: string; env: NodeJS.ProcessEnv } {
  if (!build) throw Error('Frag16 Server has no engine build for this system.')
  const env = { ...process.env }
  if (process.platform === 'darwin') {
    env.DYLD_LIBRARY_PATH = root
    env.DYLD_FRAMEWORK_PATH = root
  } else if (process.platform === 'linux') {
    env.LD_LIBRARY_PATH = root
  }
  return { file: path.join(root, build[2]), env }
}

/**
 * Validates settings, prepares the engine folder and returns the command that starts the server. `pack` is Frag16's
 * map pack, where this build has it.
 */
export function plan(data: unknown, root: string, bundle: string | null = null, pack: string | null = null): Launch {
  const settings = validate(data)
  const { port, map, slots, lan, listed, folder } = settings
  checkMaps(settings, pack)
  if (!build || !installed(root)) throw Error('Install Xash3D in Settings first.')
  linkPack(root, pack)
  writeConfig(root, settings)
  // The admin plugin offers the maps this mode does; it leaves out any the server lacks.
  const metamod = prepare(root, bundle, settings.amxx, settings.rules, runnable(mapsFor(modeOf(settings)), pack))
  const bots = prepareBots(root, settings, metamod.length > 0)
  // YaPB looks for a map's graph in its own folder before its database, which an offline server can't reach.
  if (botsInstalled(root)) installGraphs(root, pack)
  const args = [
    ...metamod,
    ...bots,
    '-dedicated',
    '-nowriteconfig',
    '-noip6',
    '-ip',
    lan ? '0.0.0.0' : '127.0.0.1',
    '-port',
    String(port),
    '-rodir',
    folder,
    '-game',
    'cstrike',
    '+sv_lan',
    listed ? '0' : '1',
    '+public',
    listed ? '1' : '0',
    '+maxplayers',
    String(slots),
    '+map',
    map
  ]
  const { file, env } = engineProcess(root)
  // The Windows bundle has the libraries' debug symbols. The engine's crash handler finds them on this path, so a crash
  // report names the function and line.
  const symbols = bundle && path.join(bundle, 'symbols')
  if (symbols && fs.existsSync(symbols)) {
    env._NT_SYMBOL_PATH = [symbols, env._NT_SYMBOL_PATH].filter(Boolean).join(';')
  }
  return { file, args, options: { cwd: root, env }, bots: botsInstalled(root), console: consoleKind }
}
