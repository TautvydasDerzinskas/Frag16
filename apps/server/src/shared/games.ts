// The games Frag16 Server runs, and what sets each apart: its modes, its usual port and slots, and which sections a
// server of it has. The pages draw whatever is here, and the main process picks a game's driver by its id
// (main/games.ts), so a new game is an entry in both.
import { GAME_MODES, type GameMode, MODE_NAMES } from './modes.ts'

/** Saved with each server, so an id is never renamed. */
export const GAME_IDS = ['cs16'] as const
export type GameId = (typeof GAME_IDS)[number]

/** The parts of a server its page can show, by the ids of their panels. */
export type Section = 'terminal' | 'roster' | 'rotation' | 'rules' | 'bots' | 'plugins' | 'admins' | 'general'

/** Full-screen pictures, by file name in src/assets/art. */
export type Picture = 'war3' | 'zombie' | 'csdm' | 'gungame'

export type ModeInfo = {
  id: GameMode
  name: string
  /** What the mode is, in a few words, under its name. */
  text: string
  /** Its picture, or null for one that isn't painted yet: the page then shows the mode's colours alone. */
  picture: Picture | null
}

export type Game = {
  id: GameId
  name: string
  /** The port its servers usually have, where the first sits and the search for a free one starts. */
  port: number
  /** A new server's players unless the host chooses. */
  slots: number
  sections: readonly Section[]
  modes: readonly ModeInfo[]
}

const mode = (id: GameMode, text: string, picture: Picture | null): ModeInfo => ({
  id,
  name: MODE_NAMES[id],
  text,
  picture
})

export const GAMES: Readonly<Record<GameId, Game>> = {
  cs16: {
    id: 'cs16',
    name: 'Counter-Strike 1.6',
    port: 27015,
    slots: 22,
    sections: ['roster', 'terminal', 'rotation', 'rules', 'bots', 'plugins', 'admins', 'general'],
    modes: [
      mode('classic', 'Bombs and hostages', null),
      mode('war3', 'Races and ultimates', 'war3'),
      mode('zombie', 'Outlast the infection', 'zombie'),
      mode('csdm', 'Back in a second', 'csdm'),
      mode('gungame', 'A gun every two kills', 'gungame')
    ]
  }
}

export const isGameId = (value: unknown): value is GameId => GAME_IDS.includes(value as GameId)

const byMode = new Map(Object.values(GAMES).flatMap(game => game.modes.map(info => [info.id, { game, info }] as const)))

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
