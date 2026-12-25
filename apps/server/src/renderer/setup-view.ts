// Pure view logic for the first-run window, kept free of the DOM so it is unit tested (tests/renderer.test.ts).
import type { GameData, Progress } from '../shared/types.ts'
import { downloadLabel } from './view.ts'

export type SetupData = { installed: boolean; gameData: GameData; folder: string }

export type SetupView = {
  engineDone: boolean
  engineNote: string
  /** The engine's Install button: the desktop app's, as the Docker image brings its own engine. */
  install: boolean
  gameDone: boolean
  note: string
  /** The Download from Steam button, shown until a download starts or the files are there. */
  download: boolean
  /** The desktop app's Browse button. */
  browse: boolean
  canOpen: boolean
}

/** The window opens by itself while the server lacks what it needs, until the host opens the page or skips it. */
export const showSetup = ({ installed, gameData }: Omit<SetupData, 'folder'>): boolean => !installed || !gameData.found

/** What the window says and allows. `busy` is what this page is waiting for: the engine, or the game's files before
 * SteamCMD reports anything. */
export function setupView(
  { installed, gameData, folder }: SetupData,
  { web, progress, busy }: { web: boolean; progress: Progress | null; busy?: 'engine' | 'game' }
): SetupView {
  return {
    engineDone: installed,
    engineNote: installed
      ? 'Xash3D FWGS, the game library, AMX Mod X and YaPB.'
      : web
        ? 'Missing from this image. Use an official Frag16 Server image.'
        : busy === 'engine'
          ? 'Downloading and verifying files…'
          : 'Downloaded from GitHub and checked for you.',
    install: !installed && !web,
    gameDone: gameData.found,
    note: gameNote(gameData, folder, web, progress, busy === 'game'),
    download: gameData.steam && !gameData.found && !(busy === 'game' || gameData.downloading || progress),
    browse: !web && !gameData.found,
    canOpen: installed && gameData.found
  }
}

function gameNote(gameData: GameData, folder: string, web: boolean, progress: Progress | null, busy: boolean): string {
  if (gameData.found) return `Found in ${folder}.`
  const mount = `mount a folder that holds valve and cstrike at ${folder} and reload`
  const running = busy || gameData.downloading || !!progress
  if (progress) return web ? `${downloadLabel(progress)} · or ${mount}.` : downloadLabel(progress)
  if (running) return 'Starting Steam…'
  if (!web) return 'Choose the folder that holds both valve and cstrike.'
  return gameData.steam
    ? `About 600 MB from Valve, kept on the data volume. Or ${mount}.`
    : `This image can't download it: ${mount}.`
}
