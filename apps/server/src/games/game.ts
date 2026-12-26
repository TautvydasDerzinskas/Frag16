// What a game tells the pages about itself: its modes, its usual port and slots, and which sections a server of it
// has. Each game's own folder (games/<id>/game.ts) holds its entry; shared/games.ts collects them. Nothing here or in
// those entries may load main-process code, as the pages import them.
import type { GameMode } from '../shared/modes.ts'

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

export type Game<Id extends string = string> = {
  /** Saved with each server, so an id is never renamed. */
  id: Id
  name: string
  /** The port its servers usually have, where the first sits and the search for a free one starts. */
  port: number
  /** A new server's players unless the host chooses. */
  slots: number
  sections: readonly Section[]
  modes: readonly ModeInfo[]
}
