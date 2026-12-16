// The play page: the browser game client, at /play/, joining the server this container runs. It is built apart, in the
// repository's root workspace (apps/play), into a folder whose host.cjs is its server side: this file loads that and
// the web server mounts it. An image built without the folder has no play page.
import fs from 'node:fs'
import type http from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import type { Duplex } from 'node:stream'
import type { Snapshot } from '../shared/types.ts'

/** The server the play page joins, as it shows it. */
export type PlayServer = {
  name: string
  map: string
  players: number
  slots: number
  amxx: boolean
  port: number
  next?: string
  until?: number
}

/** What Frag16 Server gives the play page's server side. */
export type PlayContext = {
  /** The play bundle's folder: host.cjs, the page and the engine's files. */
  dir: string
  /** The folder holding valve and cstrike: Valve's game data. Read only. */
  game: string
  /** The game server's own cstrike folder, with its plugins and their files. */
  server: string
  /** Frag16's map pack's game files (main/map-pack.ts), laid out as cstrike/, where the image has the pack. */
  pack?: string
  /** The server players can join now, or null while it isn't running. */
  running(): PlayServer | null
}

/** The play page's server side, mounted at /play/. */
export type PlayHost = {
  /** Answers a GET or HEAD request for `pathname` under /play/ (still URL-encoded, without the /play/). */
  request(req: http.IncomingMessage, res: http.ServerResponse, pathname: string, query: URLSearchParams): void
  /** Takes over a WebSocket upgrade to /play/socket from this server's own page: the game's link to the server. */
  upgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): void
}

/** What host.cjs exports. */
export type PlayModule = { createPlayHost(context: PlayContext): PlayHost }

/** The play page's server side from the bundle in `context.dir`, or undefined when the image has none. */
export function loadPlay(context: PlayContext): PlayHost | undefined {
  const file = path.join(context.dir, 'host.cjs')
  if (!fs.existsSync(file)) return undefined
  const { createPlayHost } = createRequire(file)(file) as PlayModule
  return createPlayHost(context)
}

/** The server the play page may join, from Frag16 Server's snapshot: only while it is online. */
export function playServer({ state, settings }: Pick<Snapshot, 'state' | 'settings'>): PlayServer | null {
  if (state.status !== 'Online') return null
  return {
    name: state.name || settings.name,
    map: state.map || settings.map,
    players: state.players ?? 0,
    slots: state.slots || settings.slots,
    amxx: state.amxxLoaded ?? false,
    port: settings.port,
    ...(state.next ? { next: state.next } : {}),
    ...(state.until ? { until: state.until } : {})
  }
}
