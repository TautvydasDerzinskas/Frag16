// Frag16 Server's API in a browser: the calls the desktop app makes over IPC, sent to the Docker image's web server
// instead. Paths are relative, so the page also works behind a reverse proxy under a sub-path.
import { watchAccess } from './admin-api.ts'
import {
  channels,
  type LogEntry,
  type Frag16Api,
  type Progress,
  type ServerState,
  type Snapshot
} from '../shared/types.ts'
import { copyText } from './dom.ts'
import { pageAddress } from './view.ts'

async function call(name: string, arg?: unknown): Promise<unknown> {
  const response = await fetch('api/' + name, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ arg })
  })
  if (response.status === 401) location.reload()
  const { result, error } = (await response.json()) as { result?: unknown; error?: string }
  if (error) throw Error(error)
  return result ?? undefined
}

type Listeners = {
  state: ((state: ServerState) => void)[]
  log: ((entry: LogEntry) => void)[]
  refresh: ((snapshot: Snapshot) => void)[]
  progress: ((progress: Progress | null) => void)[]
}
const listeners: Listeners = { state: [], log: [], refresh: [], progress: [] }
let events: EventSource | undefined

/** Opens the event stream once. After a reconnect the page reloads the whole snapshot, since events may have been missed. */
function listen(): void {
  if (events) return
  events = new EventSource('api/events')
  watchAccess(events)
  let opened = false
  events.addEventListener('open', () => {
    if (opened)
      void call('snapshot').then(snapshot => listeners.refresh.forEach(callback => callback(snapshot as Snapshot)))
    opened = true
  })
  events.addEventListener('state', event =>
    listeners.state.forEach(callback => callback(JSON.parse(event.data) as ServerState))
  )
  events.addEventListener('log', event =>
    listeners.log.forEach(callback => callback(JSON.parse(event.data) as LogEntry))
  )
  events.addEventListener('progress', event =>
    listeners.progress.forEach(callback => callback(JSON.parse(event.data) as Progress | null))
  )
  events.addEventListener('refresh', event =>
    listeners.refresh.forEach(callback => callback(JSON.parse(event.data) as Snapshot))
  )
}

export const webApi = {
  mac: false,
  web: true,
  ...Object.fromEntries(channels.map(name => [name, (arg?: unknown) => call(name, arg)])),
  copy: async (kind: 'address' | 'logs') => {
    const text = String(await call('copy', kind))
    await copyText(kind === 'address' ? pageAddress(text, location.hostname) : text)
  },
  hide: async () => undefined,
  // The page is there when the image was built with it (apps/play); a relative path, as for the calls.
  playPage: async () => {
    const page = 'play/'
    const response = await fetch(page, { method: 'HEAD' }).catch(() => undefined)
    return response?.ok ? page : null
  },
  onState: (callback: (state: ServerState) => void) => {
    listeners.state.push(callback)
    listen()
  },
  onLog: (callback: (entry: LogEntry) => void) => {
    listeners.log.push(callback)
    listen()
  },
  onRefresh: (callback: (snapshot: Snapshot) => void) => {
    listeners.refresh.push(callback)
    listen()
  },
  onProgress: (callback: (progress: Progress | null) => void) => {
    listeners.progress.push(callback)
    listen()
  }
} as unknown as Frag16Api
