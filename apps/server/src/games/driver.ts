// What the main process asks of a game: a server's settings and their check, how its server starts, how it is asked
// who is playing, what it does for the server while it runs, its engine and its own files, and its part of a server's
// controller. Each game's own folder (games/<id>/driver.ts) holds its driver; main/games.ts collects them.
import type { SpawnOptions } from 'node:child_process'
import type { AdvertStore } from '../main/advert-store.ts'
import type { ConsoleKind } from '../main/console.ts'
import type { Server } from '../main/server.ts'
import type { GameView } from '../shared/games.ts'
import type { GameMode } from '../shared/modes.ts'
import type {
  channels,
  CommonSettings,
  LogLevel,
  Player,
  Progress,
  ServerInfo,
  ServerState,
  Snapshot
} from '../shared/types.ts'

/**
 * How to start the server; `bots` says its bots loaded with it, so bot settings can change while it runs, and `console`
 * how its console is reached (standard streams unless given).
 */
export type Launch = {
  file: string
  args: string[]
  options: SpawnOptions & { cwd: string; env: NodeJS.ProcessEnv }
  bots?: boolean
  console?: ConsoleKind
}

/**
 * A running server, as its game sees it: main/server.ts runs the process and keeps the rest. `notes` are the game's own
 * memory of the run, which only its driver reads.
 */
export type GameRun<S extends CommonSettings = CommonSettings, N = unknown> = {
  /** The settings it runs with: those it started with, then each saved while it runs. */
  settings: S
  notes: N
  /** The engine folder it runs in. */
  root?: string
  /** The map it last said it is on, and since when. The rotation counts from there. */
  map?: string
  mapSince?: number
  /** Its console, once it has one. */
  link?: { send(line: string): void }
}

/** What a driver may ask of the server that runs its game. */
export type RunTools = {
  log(message: string, level?: LogLevel): void
  /** Changes the map as a host's own request does. Fails while the server is not online or can't run the map. */
  changeMap(map: string): void
}

export type Log = (message: string, level?: LogLevel) => void
export type Channel = (typeof channels)[number]

/** A game's engine in a server's engine folder: there, the build Frag16 Server was tested with, and their downloads. */
export type GameEngine = {
  installed(root: string): boolean
  /** The installed engine is another build than the one this version of Frag16 Server was tested with. */
  outdated(root: string): boolean
  install(root: string, log: Log, signal?: AbortSignal): Promise<void>
  update(root: string, log: Log, signal?: AbortSignal): Promise<void>
}

/** What a server's controller (main/controller.ts) gives its game's part of it. */
export type ControlHost<S extends CommonSettings = CommonSettings> = {
  /** The engine folder, which Frag16 Server writes. */
  root: string
  /** What this build ships beside the engine, where this system has it. */
  bundle: string | null
  /** Frag16's map pack as the server uses it now, where this build has it. */
  pack(): string | null
  /** The folder that holds the settings file, where a game may keep files of its own. */
  dir: string
  server: Server
  /** The saved settings. */
  settings(): S
  /** Settings the host decides, which saved ones never change. */
  fixed?: Readonly<Record<string, unknown>>
  /** The advertisement pictures the host's servers share, where they do. */
  adverts?: AdvertStore
  /** Saves settings the game's own call changed, and gives a running server the files it reads again. */
  save(next: S): S
  snapshot(): Snapshot
  /** Tells the host that what it shows of the server may have changed. */
  changed(): void
  /** Runs a download into the engine folder while nothing else runs, and logs its failure as well as passing it on. */
  download(task: (root: string, log: Log, signal: AbortSignal) => Promise<void>): Promise<Snapshot>
}

/** A game's part of one server's controller: what the controller asks about the game as its pages call it. */
export type GameControl<S extends CommonSettings = CommonSettings> = {
  /** The command that starts the server with these settings (the driver's `plan`, in this server's folders). */
  plan(settings: S): Launch
  /** The maps the server can run now, as its pages list them. */
  maps(settings: S): string[]
  /** Checks the server has what it takes to run `map`, and throws what is missing. */
  checkMap(settings: S, map: string): void
  /**
   * Where the files players' games fetch from the server are: its own folder in the engine folder, and for a game that
   * uses the map pack `pack`, that pack and its folder of game files.
   */
  served(pack: string | null): { own: string; pack: string | null; packFiles?: string }
  /** What the game's pages get beyond the common snapshot. */
  view(): GameView
  /** Settings were read from disk and checked; true writes the checked ones back, as after an upgrade of their form. */
  loaded?(previous: Record<string, unknown>, settings: S): boolean
  /** A page's save, checked as settings: the ones to save, or an error for what the page may not change. */
  incoming(next: S, input: unknown): S
  /** The game's own settings that only a stopped server takes, in a form to compare. */
  startup(settings: S): unknown
  /** The game's last say on settings about to be saved: throws what keeps a server from running with them. */
  check(next: S): void
  /** Settings were saved. */
  saved?(): void
  /** The server's state changed. */
  state?(state: ServerState): void
  /** The calls only this game's pages make. */
  handlers: Partial<Record<Channel, (arg: unknown) => unknown>>
}

export type GameDriver<S extends CommonSettings = CommonSettings, N = unknown> = {
  /** The engine's name, as the log says it. */
  engine: string
  runtime: GameEngine
  /** This host can download the game's own files: `steam` is SteamCMD, where it has it. */
  canDownload(steam?: readonly string[]): boolean
  /** What a host that can't download them is told. */
  noDownload: string
  /** Downloads the game's own files into `folder`. */
  download(
    steam: readonly string[] | undefined,
    folder: string,
    log: Log,
    signal: AbortSignal,
    progress: (value: Progress | null) => void
  ): Promise<void>
  /** Its part of a server's controller. */
  control(host: ControlHost<S>): GameControl<S>
  /** Why a new server with these settings can't run in this build (`bundle`: what it ships beside the engine). */
  problem?(settings: S, bundle: string | null): string | undefined
  /** The host's stored advertisement pictures these settings use, which the servers' shared store then keeps. */
  pictures?(settings: S): (string | undefined)[]
  /** A new server's settings, running `mode` (one of the game's own) on the first of the maps it offers. */
  defaults(mode: GameMode): S
  /**
   * Checks settings from disk or a page (untrusted) and returns a clean copy, on maps their mode offers. `pack` is
   * Frag16's map pack, where this build has it.
   */
  validate(data: Record<string, unknown>, pack?: string | null): S
  /** Rewrites the files a server running from `root` reads again on each new map, after its settings were saved. */
  refresh(root: string, settings: S): void
  /**
   * Checks the settings, prepares the engine folder `root` and returns the command that starts the server. `bundle`
   * holds what this build ships beside the engine, `pack` Frag16's map pack and `pictures` the host's own, where the
   * build has them.
   */
  plan(data: unknown, root: string, bundle?: string | null, pack?: string | null, pictures?: AdvertStore | null): Launch
  /** What the server on this port says about itself, or undefined when it doesn't answer as this game. */
  query(port: number): Promise<ServerInfo | undefined>
  /** Who is on the server on this port. */
  players(port: number): Promise<Player[] | undefined>
  /** The folder holds the game's own files. */
  hasData(folder: string): boolean

  // While a server runs. Lines are console lines, which main/server.ts sends.

  /** The game's notes on a server that starts with `launch`. */
  begin(launch: Launch): N
  /** One line the server's console printed, without colours or its time. */
  heard(run: GameRun<S, N>, line: string): void
  /**
   * The lines that take the server from the settings it runs with to `next`, saved while it runs. `rotationChanged`
   * says its rotation is among what changed: the map's time then starts over.
   */
  configure(run: GameRun<S, N>, next: S, rotationChanged: boolean): string[]
  /** The line that names where players' games download the files they lack; '' leaves that to the engine. */
  downloadFrom(url: string): string
  /** Checks the server can change to `map` now, and returns the line that changes it. */
  changeMap(run: GameRun<S, N>, map: string, pack: string | null): string
  /** The commands a host may type into its console as they are, besides say, changelevel, clear and help. */
  commands(run: GameRun<S, N>): string[]
  /** The server answered from another map than at its last answer, or for the first time. */
  mapChanged(run: GameRun<S, N>, tools: RunTools): void
  /** What the game adds to the state of a server that answered: its players as the game knows them, and its own. */
  online(run: GameRun<S, N>, players: Player[] | undefined): Partial<ServerState>
  /** Called after each answer, once the server's state says it is online. */
  answered?(run: GameRun<S, N>): void
  /**
   * Sees to a rotating server's next map: it is to change to `next` at `until` (milliseconds), with `players` on it
   * now. Called after each answer, so it must not repeat what it already did.
   */
  rotate(
    run: GameRun<S, N>,
    due: { next: string; until: number; players: number },
    pack: string | null,
    tools: RunTools
  ): void
}
