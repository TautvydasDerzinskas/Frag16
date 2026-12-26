// The games Frag16 Server runs. Each has its own folder under src/games: what the pages show of it (game.ts), its own
// settings (settings.ts) and what the main process does for it (driver.ts, collected in main/games.ts). A new game is a
// folder there and a line in each collection.
import { cs16 } from '../games/cs16/game.ts'
import type { Cs16Settings, Cs16View } from '../games/cs16/settings.ts'
import type { Game as AnyGame, ModeInfo } from '../games/game.ts'
import { GAME_MODES, type GameMode } from './modes.ts'

export type { ModeInfo, Picture, Section } from '../games/game.ts'

export const GAMES = { cs16 } as const satisfies Record<string, AnyGame>
export type GameId = keyof typeof GAMES
/** A server's settings: what every server has (CommonSettings) and its game's own, told apart by `game`. */
export type Settings = Cs16Settings
export type Game = AnyGame<GameId, Settings>
/** What a game's pages get beyond the common snapshot. */
export type GameView = Cs16View
/** A snapshot's game part: the server's settings and its game's view of it. */
export type GameSnapshot = { settings: Cs16Settings } & Cs16View
/** Saved with each server, so an id is never renamed. */
export const GAME_IDS = Object.keys(GAMES) as GameId[]

export const isGameId = (value: unknown): value is GameId => GAME_IDS.includes(value as GameId)

const byMode = new Map(
  Object.values(GAMES as Record<GameId, Game>).flatMap(game =>
    game.modes.map(info => [info.id, { game, info }] as const)
  )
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

/** The game these settings are for. */
export const gameOf = (settings: Pick<Settings, 'game'>): Game => GAMES[settings.game] as Game

/** The mode a server with these settings runs, as its game reads it. */
export const modeOf = (settings: Settings): GameMode => gameOf(settings).modeOf(settings)

/** The settings running `mode`, which must be one of their game's: a server keeps its game. */
export function withMode(settings: Settings, mode: GameMode): Settings {
  const game = gameOf(settings)
  if (gameOfMode(mode).id !== game.id) throw Error(`Choose one of ${game.name}'s modes.`)
  return game.withMode(settings, mode)
}
