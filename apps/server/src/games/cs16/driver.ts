// Counter-Strike 1.6 in the main process: Xash3D with ReGameDLL, asked about itself the way Steam's server browser
// asks (query.ts), on Valve's game files (game-folder.ts, downloaded by steam.ts).
import type { GameDriver } from '../driver.ts'
import { hasGameData } from './game-folder.ts'
import { plan } from './launch.ts'
import { query, queryPlayers } from './query.ts'

export const cs16Driver: GameDriver = { plan, query, players: queryPlayers, hasData: hasGameData }
