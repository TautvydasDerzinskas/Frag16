// What a game tells the pages about itself: its modes and how a server's settings name one, its usual port and slots,
// and which sections a server of it has. Each game's own folder (games/<id>/game.ts) holds its entry; shared/games.ts collects them. Nothing here or in
// those entries may load main-process code, as the pages import them.
import type { GameMode } from '../shared/modes.ts'
import type { CommonSettings } from '../shared/types.ts'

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

/** A game's own files, in the words its pages use for them. */
export type GameFiles = {
  /** What a host who brings its own copy puts in the game folder: "a folder that holds valve and cstrike". */
  own: string
  /** The download a host that can fetch them is offered: its button, what it fetches, and the line while it starts. */
  download: { label: string; text: string; starting: string }
}

export type Game<Id extends string = string, S extends CommonSettings = CommonSettings> = {
  /** Saved with each server, so an id is never renamed. */
  id: Id
  name: string
  /** The port its servers usually have, where the first sits and the search for a free one starts. */
  port: number
  /** A new server's players unless the host chooses. */
  slots: number
  sections: readonly Section[]
  files: GameFiles
  modes: readonly ModeInfo[]
  /** The mode a server with these settings runs: one of `modes`. */
  modeOf(settings: S): GameMode
  /** The settings running `mode`, one of `modes`. The main process fits their maps to it as it checks them. */
  withMode(settings: S, mode: GameMode): S
}
