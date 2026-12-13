// The renderer's copy of the main process's state, with change notifications.
import type { ServerState, Snapshot } from '../shared/types.ts'

export type AppData = Omit<Snapshot, 'logs'>
type Listener = (data: AppData) => void

let data: AppData | undefined
const listeners = new Set<Listener>()

export function current(): AppData {
  if (!data) throw Error('Outpost has not loaded yet.')
  return data
}

function emit(): void {
  const value = current()
  for (const listener of listeners) listener(value)
}

/** Takes a full snapshot from the main process (start-up, saves, installs, refreshes). */
export function apply({ settings, maps, catalog, amxxAvailable, gamedataMismatch, installed, botsInstalled, address, state,
  hasTray }: Snapshot): void {
  data = { settings, maps, catalog, amxxAvailable, gamedataMismatch, installed, botsInstalled, address, state, hasTray }
  emit()
}

/** Takes a server state update. */
export function setState(state: ServerState): void {
  data = { ...current(), state }
  emit()
}

export function subscribe(listener: Listener): void {
  listeners.add(listener)
}

export const needsSetup = ({ installed, settings }: AppData): boolean => !installed || !settings.folder
