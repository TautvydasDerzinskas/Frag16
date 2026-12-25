// What the main process does differently for each game: how its server starts, and how it is asked who is playing. The
// words and choices the pages show are in shared/games.ts.
import type { GameId } from '../shared/games.ts'
import { hasGameData } from './game-folder.ts'
import { plan } from './launch.ts'
import { query, queryPlayers } from './query.ts'

export type GameDriver = {
  /** Checks the settings, prepares the engine folder and returns the command that starts the server. */
  plan: typeof plan
  /** What the server on this port says about itself, or undefined when it doesn't answer as this game. */
  query: typeof query
  /** Who is on the server on this port. */
  players: typeof queryPlayers
  /** The folder holds the game's own files. */
  hasData: typeof hasGameData
}

const drivers: Readonly<Record<GameId, GameDriver>> = {
  cs16: { plan, query, players: queryPlayers, hasData: hasGameData }
}

export const driverOf = (game: GameId): GameDriver => drivers[game]
