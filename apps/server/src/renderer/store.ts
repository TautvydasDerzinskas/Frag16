// The renderer's copy of the main process's state, with change notifications.
import type { Progress, ServerState, Snapshot, Updates } from '../shared/types.ts'

export type AppData = Omit<Snapshot, 'logs'>
type Listener = (data: AppData) => void

let data: AppData | undefined
const listeners = new Set<Listener>()

export function current(): AppData {
  if (!data) throw Error('Frag16 Server has not loaded yet.')
  return data
}

function emit(): void {
  const value = current()
  for (const listener of listeners) listener(value)
}

/** Takes a full snapshot from the main process (start-up, saves, installs, refreshes). */
export function apply({
  settings,
  maps,
  catalog,
  amxxAvailable,
  gamedataMismatch,
  installed,
  engineOutdated,
  botsInstalled,
  address,
  state,
  hasTray,
  gameData,
  mapPack,
  listing,
  updates
}: Snapshot): void {
  data = {
    settings,
    maps,
    catalog,
    amxxAvailable,
    gamedataMismatch,
    installed,
    engineOutdated,
    botsInstalled,
    address,
    state,
    hasTray,
    gameData,
    mapPack,
    listing,
    updates
  }
  emit()
}

/** Takes a server state update. */
export function setState(state: ServerState): void {
  data = { ...current(), state }
  emit()
}

/** Takes the version check's answer to a call the window made (checking now, or opening What's new). */
export function setUpdates(updates: Updates): void {
  data = { ...current(), updates }
  emit()
}

let progress: Progress | null = null

/** A running download's progress, or null. */
export const currentProgress = (): Progress | null => progress

/** Takes a download's progress, or null when it ends. */
export function setProgress(value: Progress | null): void {
  progress = value
  emit()
}

/** Has every part draw itself again, after something outside the snapshot changed. */
export const redraw = (): void => emit()

export function subscribe(listener: Listener): void {
  listeners.add(listener)
}

export const needsSetup = ({ installed, settings, gameData }: AppData): boolean =>
  !installed || !settings.folder || !gameData.found
