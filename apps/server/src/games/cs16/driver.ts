// Counter-Strike 1.6 in the main process: Xash3D with ReGameDLL, asked about itself the way Steam's server browser
// asks (query.ts), on Valve's game files (game-folder.ts, downloaded by steam.ts).
import type { GameDriver } from '../driver.ts'
import { defaults, validate } from './config.ts'
import { hasGameData } from './game-folder.ts'
import { plan, refreshConfig } from './launch.ts'
import { query, queryPlayers } from './query.ts'
import type { Cs16Settings } from './settings.ts'

export const cs16Driver: GameDriver<Cs16Settings> = {
  defaults,
  validate,
  refresh: refreshConfig,
  plan,
  query,
  players: queryPlayers,
  hasData: hasGameData
}
