// The Docker page's list of servers (design/multi-server.html, option A): what each part says and allows. Kept free of
// the DOM so the rules are unit tested (tests/list-view.test.ts).
import { type GameMode, MODE_NAMES } from '../../shared/modes.ts'
import { FIRST_PORT, nextPort, portProblem, type PortUser, PUBLISHED_PORTS, publishLines } from '../../shared/ports.ts'
import type { Fleet, FleetServer, GameData, Progress, ServerDraft } from '../../shared/types.ts'
import { plural } from '../format.ts'
import { downloadLabel, downloadShare, busyReason, isActive, isBusy, isChanging } from '../view.ts'

/** A new server's players unless the host chooses: the desktop app's default. */
export const DEFAULT_SLOTS = 22

export const isOnline = (server: Pick<FleetServer, 'status'>): boolean => server.status === 'Online'

/** The Players column: "14" of " / 22" while online, a dash otherwise. */
export const playersText = (server: FleetServer): { count: string; of: string } => ({
  count: isOnline(server) ? String(server.players) : '–',
  of: ` / ${server.slots}`
})

/** What follows the mode under a server's name: why it failed, or that frag16.com lists it. */
export const detail = (server: FleetServer): string | undefined =>
  server.status === 'Failed' ? server.error : server.listed ? 'listed' : undefined

/** "3 of 8 servers · 2 online". */
export const countLine = ({ servers, max }: Pick<Fleet, 'servers' | 'max'>): string =>
  `${servers.length} of ${max} servers · ${servers.filter(isOnline).length} online`

/** "23 players" on the servers that are online. */
export const playersLine = (servers: readonly FleetServer[]): string =>
  plural(
    servers.filter(isOnline).reduce((sum, server) => sum + server.players, 0),
    'player',
    'players'
  )

export type ServerToggle = { action: 'start' | 'stop'; label: string; disabled: boolean; title: string }

/** A row's Start or Stop button. It waits while the server starts or stops, and for its engine and the game data. */
export function serverToggle(server: FleetServer): ServerToggle {
  if (isActive(server.status))
    return {
      action: 'stop',
      label: 'Stop',
      disabled: isChanging(server.status),
      title: (isChanging(server.status) && busyReason(server.status)) || `Stop ${server.name}`
    }
  return server.ready
    ? { action: 'start', label: 'Start', disabled: false, title: `Start ${server.name}` }
    : { action: 'start', label: 'Start', disabled: true, title: 'It starts once the game data is here' }
}

/** A row's Play button: the game on that server, which has to be online to join. */
export const playTitle = (server: FleetServer): string =>
  isOnline(server) ? `Play on ${server.name} in a new tab` : `Start ${server.name} to play on it`

/** Why a server can't be deleted now, as the menu says it, or undefined when it can. */
export function deleteBlock(server: FleetServer, servers: readonly FleetServer[]): string | undefined {
  if (servers.length <= 1) return 'the only one'
  if (isActive(server.status)) return 'stop it first'
  return undefined
}

/** Why a server can't be edited now, as the menu says it, or undefined when it can: between states nothing saves. */
export const editBlock = ({ status }: Pick<FleetServer, 'status'>): string | undefined =>
  isBusy(status) ? status.toLowerCase() : undefined

/** The edit window's note while the server is running: what can't change, or why nothing can be saved. */
export function editLock({ name, status }: Pick<FleetServer, 'name' | 'status'>): string | undefined {
  if (!isActive(status)) return undefined
  return busyReason(status) ?? `${name} is running: stop it to change its mode, port or players.`
}

/** Every other server's name and port: what a port mustn't clash with. */
export const otherPorts = (servers: readonly FleetServer[], except?: number): PortUser[] =>
  servers.filter(server => server.id !== except).map(({ name, port }) => ({ name, port }))

/** The first free port for a server, beside every other one. */
export const freePort = (
  fleet: Pick<Fleet, 'servers' | 'webPort' | 'servicePort'>,
  except?: number
): number | undefined =>
  nextPort(
    otherPorts(fleet.servers, except).map(user => user.port),
    fleet.webPort,
    undefined,
    fleet.servicePort
  )

export type PortCheck = {
  tone: 'ok' | 'warn' | 'bad' | 'lock'
  text: string
  /** A free port to offer in its place. */
  fix?: number
}

/** What the port field says as the host types: free, outside what the examples publish, taken, or locked. */
export function portCheck(
  port: number,
  fleet: Pick<Fleet, 'servers' | 'webPort' | 'servicePort'>,
  editing?: Pick<FleetServer, 'id' | 'name' | 'status'>
): PortCheck {
  if (editing && isActive(editing.status)) return { tone: 'lock', text: `Stop ${editing.name} to change its port.` }
  const problem = portProblem(port, otherPorts(fleet.servers, editing?.id), fleet.webPort, fleet.servicePort)
  if (problem) return { tone: 'bad', text: problem, fix: freePort(fleet, editing?.id) }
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
    slots: from?.slots ?? DEFAULT_SLOTS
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
  /** The Download from Steam button. */
  download: boolean
  /** The download's share done, 0 to 100, while one runs. */
  share?: number
}

/** The dock's game data: here for every server, downloading, or missing. */
export function gameDataView(gameData: GameData, folder: string, progress: Progress | null): GameDataView {
  if (gameData.found) return { tone: 'ok', text: 'Half-Life and Counter-Strike, for every server.', download: false }
  if (progress || gameData.downloading)
    return {
      tone: 'busy',
      text: progress ? downloadLabel(progress) : 'Starting Steam…',
      download: false,
      share: progress ? downloadShare(progress) : 0
    }
  return gameData.steam
    ? {
        tone: 'missing',
        text: 'Not here yet: about 600 MB from Valve, once for every server.',
        download: true
      }
    : {
        tone: 'missing',
        text: `Mount a folder that holds valve and cstrike at ${folder}, then reload.`,
        download: false
      }
}
