import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import type { LogEntry, LogLevel, ServerState, ServerStatus, Settings } from '../shared/types.ts'
import { changedAt, readPlayers, withRoles } from './admins.ts'
import { pluginCvars } from './amxx.ts'
import { botCvars } from './bots.ts'
import {
  type ConsoleLink,
  freePort,
  logFile,
  readLines,
  stdioLink,
  tailLines,
  xrconArgs,
  xrconLink
} from './console.ts'
import { checkData, type Launch } from './launch.ts'
import { validDownloadUrl } from './downloads.ts'
import { extraMaps } from './map-pack.ts'
import { mapsFor } from '../shared/maps.ts'
import { modeOf } from '../shared/modes.ts'
import { changes, ruleCvars } from './rules.ts'
import { checkPort, query, queryPlayers } from './query.ts'

export type Run = {
  settings: Settings
  readyPlugins: Set<string>
  child?: ChildProcessWithoutNullStreams
  /** The server's console: commands go in through it. */
  link?: ConsoleLink
  /** On Windows, the engine's log file being followed for its output. */
  tail?: { stop(): Promise<void> }
  closed?: Promise<void>
  timer?: NodeJS.Timeout
  fallback?: NodeJS.Timeout
  deadline?: number
  stopping?: boolean
  failure?: string
  amxxLoaded?: boolean
  /** YaPB loaded with the server, so bot settings reach it live. */
  bots?: boolean
  map?: string
  mapSince?: number
  since?: number
  /** The engine folder the server runs in, where the admin plugin keeps its files. */
  root?: string
  /** Where players' games download files from, as last set (sv_downloadurl). */
  downloadUrl?: string
  /** The next map and deadline last sent to Frag16's map-change plugin. */
  rotationConfig?: string
  /** The map whose due signal was sent to Frag16's map-change plugin. */
  rotationPending?: string
}

const pluginReady = new Map([
  ['[Frag16] Ultimate Sounds 1.7 ready', 'ultimate_sounds'],
  ['[Frag16] StatsX ready', 'statsx'],
  ['[Frag16] War3FT ready', 'war3ft'],
  ['[Frag16] Zombie Plague 5.0.8 ready', 'zombie_plague'],
  ['[Frag16] CSDM ready', 'frag16_csdm'],
  ['[Frag16] GunGame ready', 'frag16_gungame'],
  ['[Frag16] Map change plugin ready', 'frag16_mapchange']
])

export function schedule(
  { rotate, pool }: Pick<Settings, 'rotate' | 'pool'>,
  current: string,
  started: number
): { next?: string; until?: number } {
  if (!rotate) return {}
  const index = pool.findIndex(item => item.map === current)
  // A manually selected guest map runs for 20 minutes, then rejoins the pool.
  const minutes = pool[index]?.minutes ?? 20
  return { next: pool[(index + 1) % pool.length]?.map, until: started + minutes * 60000 }
}

export class Server extends EventEmitter {
  state: ServerState = { status: 'Offline' }
  logs: LogEntry[] = []
  run: Run | null = null
  private readonly launcher: (settings: Settings) => Launch
  /** Frag16's map pack, where this build has it. */
  private readonly pack: () => string | null

  constructor(launcher: (settings: Settings) => Launch, pack: () => string | null = () => null) {
    super()
    this.launcher = launcher
    this.pack = pack
  }

  update(status: ServerStatus, details: Partial<ServerState> = {}): void {
    this.state = { status, ...details }
    this.emit('state', this.state)
  }

  log(message: string, level: LogLevel = 'info'): void {
    const line: LogEntry = { time: Date.now(), level, message: message.slice(0, 2048) }
    this.logs.push(line)
    if (this.logs.length > 500) this.logs.shift()
    this.emit('log', line)
  }

  async start(settings: Settings): Promise<void> {
    if (this.run) throw Error('A server is already active.')
    const run: Run = { settings, readyPlugins: new Set() }
    this.run = run
    this.update('Starting')
    try {
      const launch = this.launcher(settings)
      run.bots = !!launch.bots
      run.root = launch.options.cwd
      await checkPort(settings.port, settings.lan)
      const xrcon = launch.console === 'xrcon' ? await freePort() : 0
      if (this.run !== run) return
      let args = launch.args
      const log = path.join(launch.options.cwd, logFile)
      if (xrcon) {
        args = [...args, ...xrconArgs(xrcon)]
        // The engine truncates its log when it opens it; a stale one must not be read as this run's output.
        fs.rmSync(log, { force: true })
      }
      this.log(`Starting ${settings.map} on UDP port ${settings.port}.`)
      const child = spawn(launch.file, args, {
        windowsHide: true,
        ...launch.options,
        stdio: 'pipe'
      }) as ChildProcessWithoutNullStreams
      run.child = child
      child.stdin.on('error', () => {}) // The child can exit while quit is in flight.
      const output = (text: string) => {
        text = stripVTControlCharacters(text).replace(/^\[\d\d:\d\d:\d\d\] /, '')
        if (text.startsWith('[Frag16] AMX Mod X core loaded')) run.amxxLoaded = true
        if (text.includes('-------- Mapchange to ')) run.readyPlugins.clear()
        const plugin = pluginReady.get(text)
        if (plugin) run.readyPlugins.add(plugin)
        if (text.trim()) this.log(text, 'output')
      }
      if (xrcon) {
        // The log has every line; anything on the pipes would repeat it. They are still drained, so they never fill.
        child.stdout.resume()
        child.stderr.resume()
        run.tail = tailLines(log, output)
        run.link = xrconLink(xrcon, message => this.log(message, 'error'))
      } else {
        readLines(child, output)
        run.link = stdioLink(child)
      }
      child.once('error', e => {
        run.failure = e.message
      })
      run.closed = new Promise<void>(resolve => {
        child.once('close', async (code, signal) => {
          clearInterval(run.timer)
          clearTimeout(run.fallback)
          run.link?.close()
          // The last lines the engine logged come before the stop or failure they explain.
          await run.tail?.stop()
          this.run = null
          if (run.stopping) {
            this.log('Server stopped.')
            this.update('Offline')
          } else {
            this.fail(run.failure || 'Server exited (' + (signal || code) + '). See the console for details.')
          }
          resolve()
        })
      })
      run.deadline = Date.now() + 30000
      run.timer = setInterval(() => this.poll(run, settings.port), 2000)
    } catch (error) {
      if (this.run === run) {
        this.run = null
        this.fail(error instanceof Error ? error.message : String(error))
      }
    }
  }

  fail(message: string): void {
    this.log(message, 'error')
    this.update('Failed', { error: message })
  }

  configure(settings: Settings): void {
    const run = this.run
    if (!run?.child) return
    if (run.settings.name !== settings.name) {
      run.link?.send(`hostname "${settings.name}"`)
    }
    // Each rule reaches the game when it next reads its variable: some at once, others at the next round.
    const cvars = ({ rules, amxx, bots }: Settings) => [
      ...ruleCvars(rules),
      ...(amxx.enabled ? pluginCvars(rules) : []),
      ...(run.bots ? botCvars(bots) : [])
    ]
    for (const line of changes(cvars(run.settings), cvars(settings))) run.link?.send(line)
    const rotationChanged =
      JSON.stringify(run.settings.pool) !== JSON.stringify(settings.pool) || run.settings.rotate !== settings.rotate
    if (rotationChanged) {
      run.mapSince = Date.now()
      run.rotationConfig = undefined
      run.rotationPending = undefined
    }
    run.settings = settings
  }

  /**
   * Names where players' games download the files they lack (sv_downloadurl, from downloads.ts), or '' to leave it to
   * the engine. Kept until the server stops, so it's sent again only when it changes.
   */
  downloadFrom(url: string): void {
    const run = this.run
    // The engine starts with none.
    if (this.state.status !== 'Online' || !run?.link || (run.downloadUrl ?? '') === url) return
    if (url && !validDownloadUrl(url)) {
      this.log(`Ignoring the download address ${url}: it isn't an http:// or https:// address ending in /.`, 'error')
      return
    }
    run.downloadUrl = url
    run.link.send(`sv_downloadurl "${url}"`)
  }

  changeMap(map: string): void {
    if (this.state.status !== 'Online') throw Error('The server must be online to change maps.')
    const run = this.run
    if (!run?.child || !mapsFor(modeOf(run.settings), extraMaps(this.pack())).includes(map))
      throw Error('Choose a map this server offers.')
    checkData(run.settings.folder, map, this.pack())
    this.log('Changing map to ' + map + '…')
    run.mapSince = Date.now()
    run.link?.send('changelevel ' + map)
  }

  /** Sends one of the admin plugin's console commands. It answers in the console and in its files. */
  adminCommand(line: string): void {
    const run = this.run
    if (this.state.status !== 'Online' || !run?.link) throw Error('Wait for the server to come online, or stop it.')
    if (!run.settings.amxx?.enabled || !run.amxxLoaded) throw Error("AMX Mod X isn't running on this server.")
    run.link.send(line)
  }

  command(value: unknown): void {
    if (typeof value !== 'string') throw Error('Expected a command.')
    const text = value.trim()
    const diagnostics = this.run?.settings.amxx?.enabled
      ? ['meta list', 'amxx version', 'amxx plugins', 'amxx modules']
      : []
    if (text === 'help') {
      this.log(
        'Commands: status, users, say <message>, changelevel <map>, clear, help' +
          diagnostics.map(cmd => ', ' + cmd).join('')
      )
      return
    }
    if (this.state.status !== 'Online') throw Error('Start the server before sending a command.')
    if (text.startsWith('changelevel ')) return this.changeMap(text.slice(12))
    const allowed = ['status', 'users', ...diagnostics].includes(text) || /^say [\p{L}\p{N} .,!?_-]{1,120}$/u.test(text)
    if (!allowed) throw Error('Unknown command or invalid arguments. Type help for commands.')
    this.log('> ' + text, 'input')
    this.run?.link?.send(text)
  }

  async poll(run: Run, port: number): Promise<void> {
    const info = await query(port)
    const queried = info?.players ? await queryPlayers(port) : []
    if (this.run !== run || run.stopping) return
    // With the admin plugin, each player's user ID and role, and when it last changed its admins.
    const admin = run.settings.amxx?.enabled && run.root ? run.root : undefined
    const roster = admin && queried ? withRoles(queried, readPlayers(admin)) : queried
    if (info) {
      if (this.state.status !== 'Online') this.log('Server is responding. Ready for players.', 'success')
      run.since ||= Date.now()
      run.deadline = Date.now() + 10000
      if (run.map !== info.map) {
        if (run.settings.amxx?.enabled) {
          if (run.amxxLoaded) run.link?.send('amxx plugins')
          else this.log('AMX Mod X did not confirm startup. Check the console output.', 'error')
        }
        run.map = info.map
        run.mapSince = Date.now()
        run.rotationConfig = undefined
        run.rotationPending = undefined
      }
      const rotation = schedule(run.settings, info.map, run.mapSince ?? Date.now())
      const unconfirmed = [...pluginReady.values()].filter(
        id => run.settings.amxx?.plugins.includes(id) && !run.readyPlugins.has(id)
      )
      this.update('Online', {
        ...info,
        roster,
        amxxLoaded: !!run.amxxLoaded,
        unconfirmed,
        since: run.since,
        ...rotation,
        ...(admin ? { adminsChanged: changedAt(admin) } : {})
      })
      const mapChangePluginReady = run.settings.amxx?.enabled && run.readyPlugins.has('frag16_mapchange')
      if (rotation.next && rotation.until) {
        if (mapChangePluginReady) {
          try {
            const config = `${rotation.next}:${Math.floor(rotation.until / 1000)}`
            if (run.rotationConfig !== config) {
              run.link?.send(`frag16_mapchange_set ${rotation.next} ${Math.floor(rotation.until / 1000)}`)
              run.rotationConfig = config
            }
            if (Date.now() >= rotation.until && run.rotationPending !== rotation.next) {
              run.link?.send(`frag16_mapchange_due ${rotation.next}`)
              run.rotationPending = rotation.next
              this.log(`The map rotation is due. Waiting for the final round before changing to ${rotation.next}.`)
            }
          } catch (e) {
            this.log(e instanceof Error ? e.message : String(e), 'error')
            run.mapSince = Date.now()
          }
        } else if (Date.now() >= rotation.until) {
          this.log(`The final-round warning plugin isn't ready; changing to ${rotation.next} now.`)
          try {
            this.changeMap(rotation.next)
          } catch (e) {
            this.log(e instanceof Error ? e.message : String(e), 'error')
            run.mapSince = Date.now()
          }
        }
      } else if (mapChangePluginReady && run.rotationConfig !== '') {
        try {
          run.link?.send('frag16_mapchange_clear')
          run.rotationConfig = ''
          run.rotationPending = undefined
        } catch (e) {
          this.log(e instanceof Error ? e.message : String(e), 'error')
        }
      }
    } else if (Date.now() > (run.deadline ?? 0) && this.state.status !== 'No response') {
      this.log('No reply from Xash3D. Check server output and UDP port forwarding.', 'error')
      this.update('No response')
    }
  }

  async stop(): Promise<void> {
    const run = this.run
    if (!run) return
    if (!run.child) {
      this.run = null
      this.update('Offline')
      return
    }
    if (run.stopping) return run.closed
    run.stopping = true
    clearInterval(run.timer)
    this.update('Stopping')
    run.link?.close('quit')
    run.fallback = setTimeout(() => {
      run.child?.kill('SIGKILL')
    }, 2000)
    return run.closed
  }
}
