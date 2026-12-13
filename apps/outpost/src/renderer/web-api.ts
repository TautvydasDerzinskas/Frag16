// Outpost's API in a browser: the calls the desktop app makes over IPC, sent to the Docker image's web server instead.
// Paths are relative, so the page also works behind a reverse proxy under a sub-path.
import { channels, type LogEntry, type OutpostApi, type Progress, type ServerState, type Snapshot } from '../shared/types.ts'
import { pageAddress } from './view.ts'

async function call(name: string, arg?: unknown): Promise<unknown> {
  const response = await fetch('api/' + name, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ arg })
  })
  const { result, error } = (await response.json()) as { result?: unknown; error?: string }
  if (error) throw Error(error)
  return result ?? undefined
}

/** Copies text. The async clipboard needs HTTPS or localhost; on a plain-HTTP address the older copy command works. */
export async function copyText(text: string): Promise<void> {
  if (window.isSecureContext && navigator.clipboard) return navigator.clipboard.writeText(text)
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.append(area)
  area.select()
  const copied = document.execCommand('copy')
  area.remove()
  if (!copied) throw Error('The browser refused to copy.')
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
  let opened = false
  events.addEventListener('open', () => {
    if (opened) void call('snapshot').then(snapshot => listeners.refresh.forEach(callback => callback(snapshot as Snapshot)))
    opened = true
  })
  events.addEventListener('state', event => listeners.state.forEach(callback => callback(JSON.parse(event.data) as ServerState)))
  events.addEventListener('log', event => listeners.log.forEach(callback => callback(JSON.parse(event.data) as LogEntry)))
  events.addEventListener('progress', event => listeners.progress.forEach(callback => callback(JSON.parse(event.data) as Progress | null)))
  events.addEventListener('refresh', event => listeners.refresh.forEach(callback => callback(JSON.parse(event.data) as Snapshot)))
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
  onState: (callback: (state: ServerState) => void) => { listeners.state.push(callback); listen() },
  onLog: (callback: (entry: LogEntry) => void) => { listeners.log.push(callback); listen() },
  onRefresh: (callback: (snapshot: Snapshot) => void) => { listeners.refresh.push(callback); listen() },
  onProgress: (callback: (progress: Progress | null) => void) => { listeners.progress.push(callback); listen() }
} as unknown as OutpostApi
