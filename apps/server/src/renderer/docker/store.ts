// The Docker page's copy of the container's servers and what they share, with change notifications.
import type { GameId } from '../../shared/games.ts'
import type { Fleet, FleetServer, Progress, Updates } from '../../shared/types.ts'

export type ListData = {
  fleet: Fleet
  /** A game data download's progress, or null. */
  progress: Progress | null
  /** The game whose files the page asked for and hasn't had its answer about yet. */
  downloading: GameId | null
  /** The server on the stage. */
  selected: number
}
type Listener = (data: ListData) => void

let data: ListData | undefined
const listeners = new Set<Listener>()

export function current(): ListData {
  if (!data) throw Error('Frag16 Server has not loaded yet.')
  return data
}

function set(next: Partial<ListData>): void {
  data = { ...current(), ...next }
  for (const listener of listeners) listener(data)
}

/** Takes the first answer, and tells every part. */
export function start(fleet: Fleet, selected: number): void {
  data = { fleet, progress: null, downloading: null, selected }
  set({})
}

/** The whole list: after a change to it, the game data or the version check. */
export const setFleet = (fleet: Fleet): void => set({ fleet })
/** The servers alone, as one starts, stops, fills up or changes. */
export const setServers = (servers: FleetServer[]): void => set({ fleet: { ...current().fleet, servers } })
export const setUpdates = (updates: Updates): void => set({ fleet: { ...current().fleet, updates } })
export const setProgress = (progress: Progress | null): void => set({ progress })
export const setDownloading = (downloading: GameId | null): void => set({ downloading })
export const setSelected = (selected: number): void => set({ selected })

export function subscribe(listener: Listener): void {
  listeners.add(listener)
}

/** The server with this id now, or undefined once it's gone. */
export const server = (id: number): FleetServer | undefined => current().fleet.servers.find(item => item.id === id)
