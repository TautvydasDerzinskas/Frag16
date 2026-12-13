// Pure view logic for the first-run plate in a browser, kept free of the DOM so it is unit tested
// (tests/renderer.test.ts).
import type { GameData, Progress } from '../shared/types.ts'
import { downloadLabel } from './view.ts'

export type SetupView = {
  engineDone: boolean
  engineNote: string
  gameDone: boolean
  note: string
  /** The Download from Steam button, shown until a download starts or the files are there. */
  download: boolean
  canOpen: boolean
}

/** The plate shows in a browser while the game data is missing, until the host opens the app or skips it. */
export const showSetup = (web: boolean, gameData: GameData): boolean => web && !gameData.found

/** What the plate says and allows for this engine, game data, folder and download (`busy` once it is asked for, before
 * SteamCMD reports anything). */
export function setupView(
  installed: boolean,
  gameData: GameData,
  folder: string,
  progress: Progress | null,
  busy = false
): SetupView {
  const mount = `mount a folder that holds valve and cstrike at ${folder} and reload`
  const running = busy || gameData.downloading || !!progress
  const note = gameData.found
    ? `Found in ${folder}.`
    : progress
      ? `${downloadLabel(progress)} · or ${mount}.`
      : running
        ? 'Starting Steam…'
        : gameData.steam
          ? `Or ${mount}.`
          : `This image can't download it: ${mount}.`
  return {
    engineDone: installed,
    engineNote: installed
      ? 'Xash3D FWGS, the game library, AMX Mod X and YaPB are in this image.'
      : 'Not in this image. Install it in Settings, under General.',
    gameDone: gameData.found,
    note: note.charAt(0).toUpperCase() + note.slice(1),
    download: gameData.steam && !gameData.found && !running,
    canOpen: gameData.found
  }
}
