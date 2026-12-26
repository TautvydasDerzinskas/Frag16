// A game's own files when one container runs several servers of it: one folder, read only to each, downloaded once for
// all of them (Valve's game data, from Steam). A server's page that asks while the download runs waits for that one rather than starting another.
import type { LogLevel, Progress } from '../shared/types.ts'
import type { GameDriver } from '../games/driver.ts'

type Log = (message: string, level?: LogLevel) => void

export type SharedGameData = {
  /** This host can download it. */
  readonly steam: boolean
  downloading(): boolean
  /** Downloads the game data, its lines going to `log`, or waits for the download already running. */
  download(log: Log): Promise<void>
  /** Stops a download, and resolves once it has ended. Nothing starts after. */
  close(): Promise<void>
}

export type GameDataHost = {
  /** The game whose files they are. */
  driver: Pick<GameDriver, 'hasData' | 'canDownload' | 'noDownload' | 'download'>
  /** The folder that holds them, or will. */
  folder: string
  /** SteamCMD (its path, after any interpreter), where this host has it. */
  steam?: readonly string[]
  /** A download's progress, then null when it ends. */
  progress: (value: Progress | null) => void
  /** A download started or ended. */
  changed: () => void
  /** The download itself: the driver's, or a stand-in in tests. */
  run?: GameDriver['download']
}

export function createGameData({
  driver,
  folder,
  steam,
  progress,
  changed,
  run = driver.download
}: GameDataHost): SharedGameData {
  let running: Promise<void> | null = null
  let abort: AbortController | undefined
  let closed = false
  return {
    steam: driver.canDownload(steam),
    downloading: () => !!running,
    download(log) {
      if (running) return running
      if (closed) return Promise.reject(Error('Frag16 Server is stopping.'))
      if (!driver.canDownload(steam)) return Promise.reject(Error(driver.noDownload))
      if (driver.hasData(folder)) return Promise.resolve()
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
