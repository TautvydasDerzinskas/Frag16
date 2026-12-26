// Valve's game data from Steam: SteamCMD downloads the Half-Life dedicated server (app 90) with Counter-Strike into
// the game folder, signed in anonymously. Only the Docker image ships SteamCMD, and the files go to its data volume,
// never into the image.
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import fs from 'node:fs'
import type { LogLevel, Progress } from '../../shared/types.ts'
import { readLines } from '../../main/console.ts'
import { hasGameData } from './game-folder.ts'

type Log = (message: string, level?: LogLevel) => void

/** SteamCMD's arguments: app 90 with the cstrike mod, checked file by file, into `folder`. */
export const steamArgs = (folder: string): string[] => [
  '+force_install_dir',
  folder,
  '+login',
  'anonymous',
  '+app_set_config',
  '90',
  'mod',
  'cstrike',
  '+app_update',
  '90',
  'validate',
  '+quit'
]

const progressLine = /Update state \(0x[0-9a-f]+\) ([a-z ]+), progress: [\d.]+ \((\d+) \/ (\d+)\)/i
// SteamCMD updates itself before anything else on its first run: "[ 10%] Downloading update (4,096 of 40,960 KB)...".
const updateLine = /\[\s*\d+%\] Downloading update \(([\d,]+) of ([\d,]+) KB\)/
const kilobytes = (text: string) => Number(text.replaceAll(',', '')) * 1000
// SteamCMD's verdicts on a run, worth a line in the console. Its other output is noise for a host.
const verdictLine = /^(Success!|Error!|ERROR!|FAILED|Login Failure)/

/** A progress line from SteamCMD, as its stage and bytes; undefined for any other line or one without a size yet. */
export function steamProgress(line: string): Progress | undefined {
  const update = updateLine.exec(line)
  if (update?.[1] && update[2] && kilobytes(update[2]) > 0) {
    return { stage: 'updating SteamCMD', done: kilobytes(update[1]), total: kilobytes(update[2]) }
  }
  const match = progressLine.exec(line)
  const total = Number(match?.[3])
  if (!match?.[1] || !(total > 0)) return undefined
  return { stage: match[1], done: Number(match[2]), total }
}

/** Runs SteamCMD once, reporting its progress and verdicts. Resolves when it exits, however it went. */
function run(
  command: readonly string[],
  folder: string,
  log: Log,
  signal: AbortSignal,
  progress: (value: Progress | null) => void
): Promise<void> {
  const [file, ...prefix] = command
  if (!file) throw Error('No SteamCMD to run.')
  return new Promise(resolve => {
    const child = spawn(file, [...prefix, ...steamArgs(folder)], {
      stdio: 'pipe',
      windowsHide: true
    }) as ChildProcessWithoutNullStreams
    const stop = () => child.kill()
    signal.addEventListener('abort', stop, { once: true })
    child.stdin.end()
    readLines(child, text => {
      const line = text.trim()
      const value = steamProgress(line)
      if (value) progress(value)
      else if (verdictLine.test(line)) log('Steam: ' + line, line.startsWith('Success') ? 'success' : 'error')
    })
    child.once('error', error => log('Could not run SteamCMD. ' + error.message, 'error'))
    child.once('close', () => {
      signal.removeEventListener('abort', stop)
      progress(null)
      resolve()
    })
  })
}

/** What a host without SteamCMD is told when asked to download the game data. */
export const NO_STEAM = 'This Frag16 Server cannot download game data. Choose a folder that holds valve and cstrike.'

/**
 * Downloads the game data into `folder` with SteamCMD (`command`: its path, after any interpreter). App 90 often stops
 * short of a full install on the first runs, so SteamCMD runs again, up to `attempts` times in all, until the files are
 * there.
 */
export async function downloadGame(
  command: readonly string[],
  folder: string,
  log: Log,
  signal: AbortSignal,
  progress: (value: Progress | null) => void,
  attempts = 5
): Promise<void> {
  if (!folder) throw Error('Choose a game folder first.')
  fs.mkdirSync(folder, { recursive: true })
  log(`Downloading Half-Life and Counter-Strike from Steam into ${folder} (about 600 MB).`)
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) log(`Steam stopped before the files were complete. Trying again (${attempt} of ${attempts}).`)
    await run(command, folder, log, signal, progress)
    if (signal.aborted) throw Error('Game data download stopped.')
    if (hasGameData(folder)) {
      log('Counter-Strike 1.6 game files downloaded.', 'success')
      return
    }
  }
  throw Error(
    'Steam did not finish downloading the game data. Try again, or mount a folder that holds valve and cstrike.'
  )
}
