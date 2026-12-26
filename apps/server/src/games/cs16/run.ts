// What Counter-Strike 1.6 does for a server while it runs: what it learns from the console's lines (AMX Mod X and its
// plugins loading), the console lines that apply settings saved meanwhile, the maps it may change to, the rotation its
// map change plugin carries out, and what it adds to the server's state. The driver passes these to main/server.ts,
// which runs the process and asks.
import type { Player, ServerState } from '../../shared/types.ts'
import { changedAt, readPlayers, withRoles } from '../../main/admins.ts'
import { pluginCvars } from '../../main/amxx.ts'
import { extraMaps } from '../../main/map-pack.ts'
import type { Server } from '../../main/server.ts'
import { mapsFor } from '../../shared/maps.ts'
import type { GameRun, Launch, RunTools } from '../driver.ts'
import { botCvars } from './bots.ts'
import { checkData } from './launch.ts'
import { modeOf } from './modes.ts'
import { changes, ruleCvars } from './rules.ts'
import type { Cs16Settings } from './settings.ts'

/** What frag16_admin.sma prints when an admin starts a new game on the map. */
const NEW_GAME_LINE = '[Frag16] New game'

/** What Counter-Strike remembers about a running server. */
export type Cs16Notes = {
  /** The plugins that said they are ready on this map. */
  readyPlugins: Set<string>
  amxxLoaded?: boolean
  /** The local-admin switch, changed while the admin plugin couldn't be told; sent once it can. */
  localAdmin?: boolean
  /** YaPB loaded with the server, so bot settings reach it live. */
  bots?: boolean
  /** The command already sent for this map, or null while the plugin is unavailable. */
  rotation?: string | null
}

export type Cs16Run = GameRun<Cs16Settings, Cs16Notes>

/** The notes of a server that starts, or of one a test puts together. */
export const notes = (known: Partial<Cs16Notes> = {}): Cs16Notes => ({ readyPlugins: new Set(), ...known })

export const begin = (launch: Launch): Cs16Notes => notes({ bots: !!launch.bots })

const pluginReady = new Map([
  ['[Frag16] Map change plugin ready', 'frag16_mapchange'],
  ['[Frag16] Ultimate Sounds 1.7 ready', 'ultimate_sounds'],
  ['[Frag16] StatsX ready', 'statsx'],
  ['[Frag16] War3FT ready', 'war3ft'],
  ['[Frag16] Zombie Plague 5.0.8 ready', 'zombie_plague'],
  ['[Frag16] CSDM ready', 'frag16_csdm'],
  ['[Frag16] GunGame ready', 'frag16_gungame']
])

export function heard(run: Cs16Run, text: string): void {
  const { notes } = run
  if (text.startsWith('[Frag16] AMX Mod X core loaded')) notes.amxxLoaded = true
  if (text.includes('-------- Mapchange to ')) notes.readyPlugins.clear()
  // frag16_admin.sma prints this when an admin starts a new game: the map's clock starts over, and the next answer
  // sends the plugin the new deadline.
  if (text === NEW_GAME_LINE) {
    run.mapSince = Date.now()
    notes.rotation = undefined
  }
  const plugin = pluginReady.get(text)
  if (plugin === 'frag16_mapchange') notes.rotation = undefined
  if (plugin) notes.readyPlugins.add(plugin)
}

export function configure(run: Cs16Run, next: Cs16Settings, rotationChanged: boolean): string[] {
  const lines = run.settings.name === next.name ? [] : [`hostname "${next.name}"`]
  // Each rule reaches the game when it next reads its variable: some at once, others at the next round.
  const cvars = ({ rules, amxx, bots }: Cs16Settings) => [
    ...ruleCvars(rules),
    ...(amxx.enabled ? pluginCvars(rules) : []),
    ...(run.notes.bots ? botCvars(bots) : [])
  ]
  lines.push(...changes(cvars(run.settings), cvars(next)))
  if (rotationChanged) {
    // Without arguments the plugin drops the change it was told of; the next answer tells it the new one.
    if (run.notes.rotation) lines.push('frag16_rotation')
    run.notes.rotation = undefined
  }
  return lines
}

/** sv_downloadurl, from main/downloads.ts; '' leaves downloads to the engine. */
export const downloadFrom = (url: string): string => `sv_downloadurl "${url}"`

export function changeMap(run: Cs16Run, map: string, pack: string | null): string {
  if (!mapsFor(modeOf(run.settings), extraMaps(pack)).includes(map)) throw Error('Choose a map this server offers.')
  checkData(run.settings.folder, map, pack)
  return 'changelevel ' + map
}

export const commands = (run: Cs16Run): string[] => [
  'status',
  'users',
  ...(run.settings.amxx?.enabled ? ['meta list', 'amxx version', 'amxx plugins', 'amxx modules'] : [])
]

export function mapChanged(run: Cs16Run, tools: RunTools): void {
  if (run.settings.amxx?.enabled) {
    if (run.notes.amxxLoaded) run.link?.send('amxx plugins')
    else tools.log('AMX Mod X did not confirm startup. Check the console output.', 'error')
  }
  run.notes.rotation = undefined
}

export function online(run: Cs16Run, players: Player[] | undefined): Partial<ServerState> {
  // With the admin plugin, each player's user ID and role, and when it last changed its admins.
  const admin = run.settings.amxx?.enabled && run.root ? run.root : undefined
  const roster = admin && players ? withRoles(players, readPlayers(admin)) : players
  const unconfirmed = [...pluginReady.values()].filter(
    id => run.settings.amxx?.plugins.includes(id) && !run.notes.readyPlugins.has(id)
  )
  return {
    roster,
    amxxLoaded: !!run.notes.amxxLoaded,
    unconfirmed,
    ...(admin ? { adminsChanged: changedAt(admin) } : {})
  }
}

/** Tells the admin plugin the local-admin switch that waited for it. */
export function answered(run: Cs16Run): void {
  const { notes } = run
  if (notes.localAdmin === undefined || !run.link || !notes.amxxLoaded) return
  run.link.send(`oa_local ${notes.localAdmin ? 1 : 0}`)
  notes.localAdmin = undefined
}

export function rotate(
  run: Cs16Run,
  { next, until, players }: { next: string; until: number; players: number },
  pack: string | null,
  tools: RunTools
): void {
  const { notes } = run
  const mode = modeOf(run.settings)
  const continuous = mode === 'csdm' || mode === 'gungame'
  const command = `frag16_rotation ${next} ${Math.ceil(until / 1000)} ${continuous ? 1 : 0}`
  if (notes.rotation === command) return
  try {
    if (notes.readyPlugins.has('frag16_mapchange')) {
      checkData(run.settings.folder, next, pack)
      run.link?.send(command)
      notes.rotation = command
    } else if (Date.now() >= until) {
      // A missing plugin must never turn a live rotation into an unannounced changelevel.
      if (!players) tools.changeMap(next)
      else if (notes.rotation === undefined) {
        tools.log('Rotation paused while players are online. The map change plugin did not start.', 'error')
        notes.rotation = null
      }
    }
  } catch (e) {
    tools.log(e instanceof Error ? e.message : String(e), 'error')
    run.mapSince = Date.now()
  }
}

/** The run of a server of this game, with its notes. */
const own = (server: Server): Cs16Run | undefined =>
  server.run?.settings.game === 'cs16' ? (server.run as Cs16Run) : undefined

/** Sends one of the admin plugin's console commands. It answers in the console and in its files. */
export function adminCommand(server: Server, line: string): void {
  const link = server.console()
  const run = own(server)
  if (!run?.settings.amxx?.enabled || !run.notes.amxxLoaded) throw Error("AMX Mod X isn't running on this server.")
  link.send(line)
}

/** Tells the admin plugin whether players on this computer are admins: now, or once the server answers again. */
export function setLocalAdmin(server: Server, on: boolean): void {
  const run = own(server)
  if (!run?.settings.amxx?.enabled) return
  run.notes.localAdmin = on
  if (server.state.status === 'Online') answered(run)
}
