// The modes Frag16's servers run, of every game. Shared by the main process, which reports a server's mode to
// frag16.com, and the pages, which show and set it. What a mode means to its game is in that game's folder
// (games/<id>/modes.ts); shared/games.ts asks the game for a server's mode (modeOf).

/**
 * The game modes this server reports, by the ids frag16.com knows them by (`GAME_MODES` in packages/protocol). Released
 * servers send them, so an id is never renamed; a new mode goes at the end, there first.
 */
export const GAME_MODES = ['classic', 'zombie', 'war3', 'csdm', 'gungame'] as const
export type GameMode = (typeof GAME_MODES)[number]
/** Each mode's name, as the page shows it. */
export const MODE_NAMES: Readonly<Record<GameMode, string>> = {
  classic: 'Classic',
  zombie: 'Zombie Plague',
  war3: 'War3FT',
  csdm: 'CSDM',
  gungame: 'GunGame'
}

export const isGameMode = (value: unknown): value is GameMode => GAME_MODES.includes(value as GameMode)
