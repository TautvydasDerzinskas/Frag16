import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import type { LogEntry, LogLevel, ServerState, ServerStatus, Settings } from '../shared/types.ts'
import {
  checkPort,
  type ConsoleLink,
  freePort,
  logFile,
  readLines,
  stdioLink,
  tailLines,
  xrconArgs,
  xrconLink
} from './console.ts'
import type { GameDriver, GameRun, Launch, RunTools } from '../games/driver.ts'
import { validDownloadUrl } from './downloads.ts'
import { driverOf } from './games.ts'
import type { GameId } from '../shared/games.ts'

/**
 * A running server: its process and console, and what its game keeps of it (GameRun: the settings, the map and the
 * game's own notes).
 */
export type Run = GameRun<Settings> & {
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
  since?: number
  /** Where players' games download files from, as last set. */
  downloadUrl?: string
}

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

/**
 * Runs one game server: starts its process, reads its console, asks it who is playing and stops it. What the console's
 * lines mean, which lines change a setting or the map, and how a rotation is carried out are its game's (the driver).
 */
export class Server extends EventEmitter {
  state: ServerState = { status: 'Offline' }
  logs: LogEntry[] = []
  run: Run | null = null
  private readonly launcher: (settings: Settings) => Launch
  /** Frag16's map pack, where this build has it. */
  private readonly pack: () => string | null
  /** The driver of a server's game. */
  private readonly driver: (run: Run) => GameDriver<Settings>
  private readonly tools: RunTools = {
    log: (message, level) => this.log(message, level),
    changeMap: map => this.changeMap(map)
  }

  /** `drivers` gives each game's driver: the games Frag16 Server runs, unless a test brings its own. */
  constructor(
    launcher: (settings: Settings) => Launch,
    pack: () => string | null = () => null,
    drivers: (game: GameId) => GameDriver<Settings> = driverOf
  ) {
    super()
    this.launcher = launcher
    this.pack = pack
    this.driver = run => drivers(run.settings.game)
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
    const run: Run = { settings, notes: undefined }
    this.run = run
    this.update('Starting')
    try {
      const launch = this.launcher(settings)
      run.notes = this.driver(run).begin(launch)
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
      const output = (text: string) => this.heard(run, text)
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

  /** One line of the game server's console output. */
  heard(run: Run, text: string): void {
    text = stripVTControlCharacters(text).replace(/^\[\d\d:\d\d:\d\d\] /, '')
    this.driver(run).heard(run, text)
    if (text.trim()) this.log(text, 'output')
  }

  fail(message: string): void {
    this.log(message, 'error')
    this.update('Failed', { error: message })
  }

  /** Applies settings saved while the server runs, as far as its game can without a restart. */
  configure(settings: Settings): void {
    const run = this.run
    if (!run?.child) return
    const rotationChanged =
      JSON.stringify(run.settings.pool) !== JSON.stringify(settings.pool) || run.settings.rotate !== settings.rotate
    for (const line of this.driver(run).configure(run, settings, rotationChanged)) run.link?.send(line)
    if (rotationChanged) run.mapSince = Date.now()
    run.settings = settings
  }

  /**
   * Names where players' games download the files they lack (from downloads.ts), or '' to leave it to the engine. Kept
   * until the server stops, so it's sent again only when it changes.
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
    run.link.send(this.driver(run).downloadFrom(url))
  }

  changeMap(map: string): void {
    if (this.state.status !== 'Online') throw Error('The server must be online to change maps.')
    const run = this.run
    if (!run?.child) throw Error('Choose a map this server offers.')
    const line = this.driver(run).changeMap(run, map, this.pack())
    this.log('Changing map to ' + map + '…')
    run.mapSince = Date.now()
    run.link?.send(line)
  }

  /** The console of the server once it is online, for lines its game's own code sends. */
  console(): ConsoleLink {
    const link = this.run?.link
    if (this.state.status !== 'Online' || !link) throw Error('Wait for the server to come online, or stop it.')
    return link
  }

  /** A command the host typed: one of Frag16's own, or one of those its game lets through to the server. */
  command(value: unknown): void {
    if (typeof value !== 'string') throw Error('Expected a command.')
    const text = value.trim()
    const run = this.run
    const passed = run ? this.driver(run).commands(run) : []
    if (text === 'help') {
      this.log('Commands: ' + [...passed, 'say <message>', 'changelevel <map>', 'clear', 'help'].join(', '))
      return
    }
    if (this.state.status !== 'Online') throw Error('Start the server before sending a command.')
    if (text.startsWith('changelevel ')) return this.changeMap(text.slice(12))
    const allowed = passed.includes(text) || /^say [\p{L}\p{N} .,!?_-]{1,120}$/u.test(text)
    if (!allowed) throw Error('Unknown command or invalid arguments. Type help for commands.')
    this.log('> ' + text, 'input')
    run?.link?.send(text)
  }

  async poll(run: Run, port: number): Promise<void> {
    const driver = this.driver(run)
    const info = await driver.query(port)
    const players = info?.players ? await driver.players(port) : []
    if (this.run !== run || run.stopping) return
    if (!info) {
      if (Date.now() > (run.deadline ?? 0) && this.state.status !== 'No response') {
        this.log(`No reply from ${driver.engine}. Check server output and UDP port forwarding.`, 'error')
        this.update('No response')
      }
      return
    }
    if (this.state.status !== 'Online') this.log('Server is responding. Ready for players.', 'success')
    run.since ||= Date.now()
    run.deadline = Date.now() + 10000
    if (run.map !== info.map) {
      driver.mapChanged(run, this.tools)
      run.map = info.map
      run.mapSince = Date.now()
    }
    const rotation = schedule(run.settings, info.map, run.mapSince ?? Date.now())
    this.update('Online', { ...info, roster: players, since: run.since, ...rotation, ...driver.online(run, players) })
    driver.answered?.(run)
    const { next, until } = rotation
    if (next && until && run.link) driver.rotate(run, { next, until, players: info.players }, this.pack(), this.tools)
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
