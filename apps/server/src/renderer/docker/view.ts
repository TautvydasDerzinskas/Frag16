// The Docker page's servers and what they share: what each part says and allows. Kept free of
// the DOM so the rules are unit tested (tests/list-view.test.ts).
import { type Game, gameOfMode } from '../../shared/games.ts'
import { type GameMode, MODE_NAMES } from '../../shared/modes.ts'
import { FIRST_PORT, nextPort, portProblem, type PortUser, PUBLISHED_PORTS, publishLines } from '../../shared/ports.ts'
import type { Fleet, FleetServer, Progress, ServerDraft, SharedFiles } from '../../shared/types.ts'
import { downloadLabel, downloadShare, isActive } from '../view.ts'

export const isOnline = (server: Pick<FleetServer, 'status'>): boolean => server.status === 'Online'

/** A server in the dock, in words: "Dust2 all day, online, 14 of 22 players". */
export const dockLabel = (server: FleetServer): string =>
  isOnline(server)
    ? `${server.name}, online, ${server.players} of ${server.slots} players`
    : `${server.name}, ${server.status.toLowerCase()}`

/** The server `step` places on from this one, round the end, or undefined when there is no other. */
export function neighbour(servers: readonly FleetServer[], id: number, step: number): number | undefined {
  const index = servers.findIndex(server => server.id === id)
  if (index < 0 || servers.length < 2) return undefined
  return servers[(index + step + servers.length) % servers.length]?.id
}

/** The server the page opens on: the one its address names (servers/<id>/), if it's there, or the first. */
export const chosen = (servers: readonly FleetServer[], pathname: string): number | undefined => {
  const id = Number(/\/servers\/(\d+)\/$/.exec(pathname)?.[1])
  return (servers.find(server => server.id === id) ?? servers[0])?.id
}

/** "3 of 8 servers · 2 online". */
export const countLine = ({ servers, max }: Pick<Fleet, 'servers' | 'max'>): string =>
  `${servers.length} of ${max} servers · ${servers.filter(isOnline).length} online`

/** Why a server can't be deleted now, or undefined when it can. */
export function deleteBlock(server: FleetServer, servers: readonly FleetServer[]): string | undefined {
  if (servers.length <= 1) return 'The container keeps at least one server.'
  if (isActive(server.status)) return 'Stop it first.'
  return undefined
}

/** Every server's name and port: what a new one's mustn't clash with. */
export const otherPorts = (servers: readonly FleetServer[]): PortUser[] =>
  servers.map(({ name, port }) => ({ name, port }))

/** The first free port for a new server. */
export const freePort = (fleet: Pick<Fleet, 'servers' | 'webPort' | 'servicePort'>): number | undefined =>
  nextPort(
    otherPorts(fleet.servers).map(user => user.port),
    fleet.webPort,
    undefined,
    fleet.servicePort
  )

export type PortCheck = {
  tone: 'ok' | 'warn' | 'bad'
  text: string
  /** A free port to offer in its place. */
  fix?: number
}

/** What the port field says as the host types: free, outside what the examples publish, or taken. */
export function portCheck(port: number, fleet: Pick<Fleet, 'servers' | 'webPort' | 'servicePort'>): PortCheck {
  const problem = portProblem(port, otherPorts(fleet.servers), fleet.webPort, fleet.servicePort)
  if (problem) return { tone: 'bad', text: problem, fix: freePort(fleet) }
  const { first, last } = PUBLISHED_PORTS
  if (port < first || port > last)
    return { tone: 'warn', text: `Free, but outside ${first}–${last}: publish it too, then recreate the container.` }
  return { tone: 'ok', text: 'Free in this container, on UDP.' }
}

/** A name no other server has: `name`, or `name 2`, `name 3`… */
export function freeName(name: string, servers: readonly Pick<FleetServer, 'name'>[]): string {
  const taken = new Set(servers.map(server => server.name))
  if (!taken.has(name)) return name
  let count = 2
  while (taken.has(`${name} ${count}`)) count++
  return `${name} ${count}`
}

/** The name a new server of `mode` gets unless the host types one. */
export const modeName = (mode: GameMode, servers: readonly Pick<FleetServer, 'name'>[]): string =>
  freeName(`Frag16 ${MODE_NAMES[mode]}`, servers)

/** The add window's first choices: a Classic server, or a copy of `from`, on the next free port. */
export function newDraft(fleet: Pick<Fleet, 'servers' | 'webPort' | 'servicePort'>, from?: FleetServer): ServerDraft {
  const mode = from?.mode ?? 'classic'
  return {
    name: from ? freeName(from.name, fleet.servers) : modeName(mode, fleet.servers),
    mode,
    port: freePort(fleet) ?? FIRST_PORT,
    slots: from?.slots ?? gameOfMode(mode).slots
  }
}

export type Source = { value: string; label: string }

/** Where a new server's rules, bots and maps come from: the defaults, or a server already here. */
export const sources = (mode: GameMode, servers: readonly FleetServer[]): Source[] => [
  { value: '', label: `${MODE_NAMES[mode]}'s defaults` },
  ...servers.map(server => ({ value: String(server.id), label: `${server.name}'s rules, bots and maps` }))
]

/** Why the add window can't add another server, or undefined when it can. */
export const addBlock = ({ servers, max, nextPort }: Pick<Fleet, 'servers' | 'max' | 'nextPort'>): string | undefined =>
  servers.length >= max
    ? `One container runs ${max} servers at most.`
    : nextPort === null
      ? 'No port is free.'
      : undefined

/** The compose file's `ports:`, for the page and every server's port. */
export function publishText({
  servers,
  webPort,
  servicePort
}: Pick<Fleet, 'servers' | 'webPort' | 'servicePort'>): string {
  const lines = publishLines(
    servers.map(server => server.port),
    webPort,
    servicePort
  )
  return ['ports:', ...lines.map(line => `  - "${line}"`)].join('\n')
}

/** The note under the ports: whether the examples' range holds every server's. */
export function publishNote({ servers, max }: Pick<Fleet, 'servers' | 'max'>): { tone: 'ok' | 'warn'; text: string } {
  const { first, last } = PUBLISHED_PORTS
  const outside = servers.map(server => server.port).filter(port => port < first || port > last)
  if (!outside.length)
    return {
      tone: 'ok',
      text: `The examples publish ${first}–${last}, room for ${max} servers. Docker passes on only the ports it published when the container started.`
    }
  const ports = outside.sort((a, b) => a - b).join(', ')
  return {
    tone: 'warn',
    text: `${ports} ${outside.length === 1 ? 'is' : 'are'} outside the examples' ${first}–${last}: publish ${outside.length === 1 ? 'it' : 'them'} as above, then recreate the container.`
  }
}

export type GameDataView = {
  tone: 'ok' | 'busy' | 'missing'
  text: string
  /** The button that downloads them. */
  download: boolean
  /** The download's share done, 0 to 100, while one runs. */
  share?: number
}

/**
 * The row of a game's own files: here for every server of the game, downloading, or missing. `progress` is the
 * container's one download, which is this game's while its files are downloading.
 */
export function gameDataView(
  { name, files }: Pick<Game, 'name' | 'files'>,
  { found, steam, downloading, folder }: SharedFiles,
  progress: Progress | null
): GameDataView {
  if (found) return { tone: 'ok', text: `Installed. Every ${name} server uses them.`, download: false }
  if (downloading)
    return {
      tone: 'busy',
      text: progress ? downloadLabel(progress) : files.download.starting,
      download: false,
      share: progress ? downloadShare(progress) : 0
    }
  return steam
    ? { tone: 'missing', text: files.download.text, download: true }
    : { tone: 'missing', text: `Mount ${files.own} at ${folder}, then reload.`, download: false }
}
