// Valve's game data when one container runs several servers: one folder, read only to each, downloaded from Steam once
// for all of them. A server's page that asks while the download runs waits for that one rather than starting another.
import type { LogLevel, Progress } from '../shared/types.ts'
import { hasGameData } from '../games/cs16/game-folder.ts'
import { downloadGame } from '../games/cs16/steam.ts'

type Log = (message: string, level?: LogLevel) => void

export type SharedGameData = {
  /** SteamCMD is there to download it. */
  readonly steam: boolean
  downloading(): boolean
  /** Downloads the game data, its lines going to `log`, or waits for the download already running. */
  download(log: Log): Promise<void>
  /** Stops a download, and resolves once it has ended. Nothing starts after. */
  close(): Promise<void>
}

export type GameDataHost = {
  /** The folder that holds, or will hold, valve and cstrike. */
  folder: string
  /** SteamCMD (its path, after any interpreter), where this host has it. */
  steam?: readonly string[]
  /** A download's progress, then null when it ends. */
  progress: (value: Progress | null) => void
  /** A download started or ended. */
  changed: () => void
  /** The download itself: steam.ts's, or a stand-in in tests. */
  run?: typeof downloadGame
}

export const NO_STEAM = 'This Frag16 Server cannot download game data. Choose a folder that holds valve and cstrike.'

export function createGameData({ folder, steam, progress, changed, run = downloadGame }: GameDataHost): SharedGameData {
  let running: Promise<void> | null = null
  let abort: AbortController | undefined
  let closed = false
  return {
    steam: !!steam,
    downloading: () => !!running,
    download(log) {
      if (running) return running
      if (closed) return Promise.reject(Error('Frag16 Server is stopping.'))
      if (!steam) return Promise.reject(Error(NO_STEAM))
      if (hasGameData(folder)) return Promise.resolve()
      abort = new AbortController()
      running = run(steam, folder, log, abort.signal, progress).finally(() => {
        running = null
        if (!closed) changed()
      })
      changed()
      return running
    },
    async close() {
      closed = true
      abort?.abort()
      await running?.catch(() => {})
    }
  }
}
