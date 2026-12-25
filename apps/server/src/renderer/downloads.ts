// The download the host started from this page, if any: the engine, the bots or the game's files. One runs at a time, and
// what it would clash with waits for it.
import { apply, current, redraw } from './store.ts'
import type { Snapshot } from '../shared/types.ts'

export type Download = 'engine' | 'bots' | 'game'
let running: Download | undefined

export const downloading = (): Download | undefined => running

/** Runs a download and takes the snapshot it ends with. The parts of the page hear of both ends. */
export async function download(kind: Download, task: () => Promise<Snapshot>): Promise<void> {
  if (running) throw Error('Wait for the current download to finish.')
  running = kind
  redraw()
  try {
    apply(await task())
  } finally {
    running = undefined
    redraw()
  }
}

/** Installs the engine, or updates the one that is there. */
const engineTask = (): Promise<Snapshot> =>
  current().installed ? window.frag16.updateEngine() : window.frag16.install()

export const installEngine = (): Promise<void> => download('engine', engineTask)

/** Asks for the folder with the game's files and saves it. Cancelling the choice changes nothing. */
export async function chooseFolder(): Promise<void> {
  const folder = await window.frag16.browse()
  if (folder) apply(await window.frag16.save({ ...current().settings, folder }))
}
