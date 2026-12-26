// The games Frag16 Server runs. Each has its own folder under src/games: what the pages show of it (game.ts) and what
// the main process does for it (driver.ts, collected in main/games.ts). A new game is a folder there and a line in
// both collections.
import { cs16 } from '../games/cs16/game.ts'
import type { Game as AnyGame, ModeInfo } from '../games/game.ts'
import { GAME_MODES, type GameMode } from './modes.ts'

export type { ModeInfo, Picture, Section } from '../games/game.ts'

export const GAMES = { cs16 } as const satisfies Record<string, AnyGame>
export type GameId = keyof typeof GAMES
export type Game = AnyGame<GameId>
/** Saved with each server, so an id is never renamed. */
export const GAME_IDS = Object.keys(GAMES) as GameId[]

export const isGameId = (value: unknown): value is GameId => GAME_IDS.includes(value as GameId)

const byMode = new Map(
  Object.values<Game>(GAMES).flatMap(game => game.modes.map(info => [info.id, { game, info }] as const))
)

/** A mode's name, words and picture. Mode ids are unique across games. */
export function modeInfo(id: GameMode): ModeInfo {
  const found = byMode.get(id)
  if (!found) throw Error(`No game has the mode ${id}.`)
  return found.info
}

/** The game a mode belongs to. */
export function gameOfMode(id: GameMode): Game {
  const found = byMode.get(id)
  if (!found) throw Error(`No game has the mode ${id}.`)
  return found.game
}

/** Every mode in the order the pages offer them. */
export const allModes = (): GameMode[] => GAME_MODES.filter(id => byMode.has(id))
