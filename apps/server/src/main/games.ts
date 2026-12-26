// Every game's main-process side, by its id. A new game adds its driver here and its entry in shared/games.ts.
import { cs16Driver } from '../games/cs16/driver.ts'
import type { GameDriver } from '../games/driver.ts'
import type { GameId, Settings } from '../shared/games.ts'

export type { GameDriver }

const drivers: Readonly<Record<GameId, GameDriver<Settings>>> = { cs16: cs16Driver }

export const driverOf = (game: GameId): GameDriver<Settings> => drivers[game]
