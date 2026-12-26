// What the main process asks of a game: how its server starts, how it is asked who is playing, and whether a folder
// holds its files. Each game's own folder (games/<id>/driver.ts) holds its driver; main/games.ts collects them.
import type { SpawnOptions } from 'node:child_process'
import type { AdvertStore } from '../main/advert-store.ts'
import type { ConsoleKind } from '../main/console.ts'
import type { Player, ServerInfo } from '../shared/types.ts'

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

export type GameDriver = {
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
