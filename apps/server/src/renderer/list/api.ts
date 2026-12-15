// The Docker page's list of servers, talking to the container's web server: its calls as POST api/<name>, its news as
// Server-Sent Events at api/events (src/web/http.ts). Paths are relative, so the page also works behind a reverse proxy
// under a sub-path.
import { watchAccess } from '../admin-api.ts'
import type { Fleet, FleetServer, NewServer, Progress, ServerEdit, Updates } from '../../shared/types.ts'

async function call<T>(name: string, arg?: unknown): Promise<T> {
  const response = await fetch('api/' + name, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ arg })
  })
  if (response.status === 401) location.reload()
  const { result, error } = (await response.json()) as { result?: T; error?: string }
  if (error) throw Error(error)
  return result as T
}

export const fleetApi = {
  servers: () => call<Fleet>('servers'),
  add: (server: NewServer) => call<Fleet>('addServer', server),
  edit: (server: ServerEdit) => call<Fleet>('editServer', server),
  remove: (id: number) => call<Fleet>('removeServer', id),
  start: (id: number) => call<unknown>('startServer', id),
  stop: (id: number) => call<unknown>('stopServer', id),
  refreshMaps: () => call<Fleet>('refreshMaps'),
  downloadGame: () => call<Fleet>('downloadGame'),
  checkUpdates: () => call<Updates>('checkUpdates'),
  seenUpdates: () => call<Updates>('seenUpdates')
}

export type FleetNews = {
  /** The servers, when one starts, stops, fills up or changes. */
  servers(servers: FleetServer[]): void
  /** The whole list, after a change to it, the game data or the version check, and after a reconnect. */
  refresh(fleet: Fleet): void
  /** A game data download's progress, or null as it ends. */
  progress(progress: Progress | null): void
}

/** Listens to the list's news. After a reconnect the whole list is asked for again, since news may have been missed. */
export function listen(news: FleetNews): void {
  const events = new EventSource('api/events')
  watchAccess(events)
  let opened = false
  events.addEventListener('open', () => {
    if (opened) void fleetApi.servers().then(news.refresh, () => undefined)
    opened = true
  })
  events.addEventListener('servers', event => news.servers(JSON.parse(event.data) as FleetServer[]))
  events.addEventListener('refresh', event => news.refresh(JSON.parse(event.data) as Fleet))
  events.addEventListener('progress', event => news.progress(JSON.parse(event.data) as Progress | null))
}

/** Each server's page, and its play page, relative to the list. */
export const serverPage = (id: number): string => `servers/${id}/`
export const playPage = (id: number): string => `servers/${id}/play/`
/** The play page as the list opens it: a match that ends comes back here (apps/play/src/page/back.ts). */
export const playLink = (id: number): string => `${playPage(id)}?from=list`

/** Whether this image has the play page: every server has it or none does. */
export async function hasPlayPage(id: number): Promise<boolean> {
  const response = await fetch(playPage(id), { method: 'HEAD' }).catch(() => undefined)
  return !!response?.ok
}
