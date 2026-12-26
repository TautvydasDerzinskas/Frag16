// Frag16 Server's API in a browser: the calls the desktop app makes over IPC, sent to the Docker image's web server
// instead. The page shows one of the container's servers at a time, and `connect` points the calls and the news at it.
import {
  channels,
  type LogEntry,
  type Frag16Api,
  type Progress,
  type ServerState,
  type Snapshot
} from '../shared/types.ts'
import { copyText } from './dom.ts'
import { pageRoot } from './page-root.ts'
import { pageAddress } from './view.ts'
import { openStream, type Stream } from './web-stream.ts'

/** The page moved on to another server before this call was answered. It has nothing to tell the host. */
export class Superseded extends Error {
  constructor() {
    super('')
  }
}

type Target = { id: number; base: string; left: Promise<never>; leave(): void; stream: Stream }
type Listeners = {
  state: ((state: ServerState) => void)[]
  log: ((entry: LogEntry) => void)[]
  refresh: ((snapshot: Snapshot) => void)[]
  progress: ((progress: Progress | null) => void)[]
}
const listeners: Listeners = { state: [], log: [], refresh: [], progress: [] }
let target: Target | undefined

/** POSTs a call and returns its result. An ended session reloads the page, which then asks to sign in. */
export async function post<T>(url: string, arg?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ arg })
  })
  if (response.status === 401) location.reload()
  const { result, error } = (await response.json()) as { result?: T; error?: string }
  if (error) throw Error(error)
  return (result ?? undefined) as T
}

/** Calls the shown server. Its answer counts only while the page still shows that server. */
function call<T>(name: string, arg?: unknown): Promise<T> {
  if (!target) return Promise.reject(Error('No server is chosen.'))
  return Promise.race([post<T>(`${target.base}api/${name}`, arg), target.left])
}

/** Each server's own address, under the container's. */
export const serverPage = (id: number): string => `${pageRoot()}servers/${id}/`

/** Points the calls and the news at a server, and returns its snapshot. Calls to the last one end as Superseded. */
export function connect(id: number): Promise<Snapshot> {
  target?.stream.close()
  target?.leave()
  let leave = () => {}
  const left = new Promise<never>((_resolve, reject) => {
    leave = () => reject(new Superseded())
  })
  // Nobody may be waiting when the page moves on.
  left.catch(() => undefined)
  const base = serverPage(id)
  const news =
    <K extends keyof Listeners>(topic: K) =>
    (data: unknown) => {
      if (target?.id === id) for (const listener of listeners[topic]) (listener as (data: unknown) => void)(data)
    }
  const stream = openStream(`${base}api/events`, {
    topics: { state: news('state'), log: news('log'), progress: news('progress'), refresh: news('refresh') },
    again: () => void call<Snapshot>('snapshot').then(news('refresh'), () => undefined)
  })
  target = { id, base, left, leave, stream }
  return call<Snapshot>('snapshot')
}

/** Whether this image has the play page: every server has it or none does. Asked once. */
let playable: Promise<boolean> | undefined
const hasPlayPage = (base: string): Promise<boolean> =>
  (playable ??= fetch(`${base}play/`, { method: 'HEAD' }).then(
    response => response.ok,
    () => false
  ))

export const webApi = {
  mac: false,
  web: true,
  ...Object.fromEntries(channels.map(name => [name, (arg?: unknown) => call(name, arg)])),
  copy: async (kind: 'address' | 'logs') => {
    const text = await call<string>('copy', kind)
    await copyText(kind === 'address' ? pageAddress(text, location.hostname) : text)
  },
  hide: async () => undefined,
  playPage: async () => {
    const base = target?.base
    return base && (await hasPlayPage(base)) && base === target?.base ? `${base}play/` : null
  },
  onState: (callback: (state: ServerState) => void) => void listeners.state.push(callback),
  onLog: (callback: (entry: LogEntry) => void) => void listeners.log.push(callback),
  onRefresh: (callback: (snapshot: Snapshot) => void) => void listeners.refresh.push(callback),
  onProgress: (callback: (progress: Progress | null) => void) => void listeners.progress.push(callback)
} as unknown as Frag16Api
