// The container's own calls: its list of servers, as POST api/<name> at the container's root, and its news as
// Server-Sent Events at api/events (src/web/http.ts). One server's calls are web-api.ts's.
import type { GameId } from '../../shared/games.ts'
import type { Fleet, FleetServer, NewServer, Progress, Updates } from '../../shared/types.ts'
import { watchAccess } from '../admin-api.ts'
import { pageRoot } from '../page-root.ts'
import { post } from '../web-api.ts'
import { openStream } from '../web-stream.ts'

const call = <T>(name: string, arg?: unknown): Promise<T> => post<T>(`${pageRoot()}api/${name}`, arg)

export const fleetApi = {
  servers: () => call<Fleet>('servers'),
  add: (server: NewServer) => call<Fleet>('addServer', server),
  remove: (id: number) => call<Fleet>('removeServer', id),
  refreshMaps: () => call<Fleet>('refreshMaps'),
  downloadGame: (game: GameId) => call<Fleet>('downloadGame', game),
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

/** Listens to the list's news. After a break the whole list is asked for again, since news may have been missed. */
export function listen(news: FleetNews): void {
  openStream(`${pageRoot()}api/events`, {
    topics: {
      servers: data => news.servers(data as FleetServer[]),
      refresh: data => news.refresh(data as Fleet),
      progress: data => news.progress(data as Progress | null)
    },
    again: () => void fleetApi.servers().then(news.refresh, () => undefined),
    connected: watchAccess
  })
}
