// What the main process asks of a game: a server's settings and their check, how its server starts, how it is asked
// who is playing, and whether a folder holds its files. Each game's own folder (games/<id>/driver.ts) holds its driver; main/games.ts collects them.
import type { SpawnOptions } from 'node:child_process'
import type { AdvertStore } from '../main/advert-store.ts'
import type { ConsoleKind } from '../main/console.ts'
import type { GameMode } from '../shared/modes.ts'
import type { CommonSettings, Player, ServerInfo } from '../shared/types.ts'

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

export type GameDriver<S extends CommonSettings = CommonSettings> = {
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
}
