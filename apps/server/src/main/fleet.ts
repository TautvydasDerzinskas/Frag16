// The servers one Docker container runs (design/multi-server.html, option A): a controller each, with its own engine
// folder and settings file, sharing the game data, its download and the version check. Server 1 keeps the paths a
// single server always had, so a volume from before has it where it was; each added server has a folder in servers/.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { isGameMode, withMode } from '../shared/modes.ts'
import { nextPort, portProblem, type PortUser } from '../shared/ports.ts'
import type {
  Fleet,
  FleetServer,
  fleetChannels,
  NewServer,
  ServerDraft,
  ServerEdit,
  Settings
} from '../shared/types.ts'
import * as amxx from './amxx.ts'
import { defaults, validate } from './config.ts'
import { type Controller, createController, type Host } from './controller.ts'
import { createGameData } from './game-data.ts'
import { hasGameData } from './launch.ts'
import { modeOf } from '../shared/modes.ts'
import type { downloadGame } from './steam.ts'
import { createUpdates } from './updates.ts'

/** The most servers one container runs: as many as frag16.com lists from one address. */
export const MAX_SERVERS = 8
/** The list of servers, by id, in the order the page shows them. */
export const LIST_FILE = 'servers.json'

export type FleetChannel = (typeof fleetChannels)[number]

/** Where a server keeps its engine and settings, and the folder that holds both when it has one of its own. */
export type ServerPaths = { root: string; file: string; dir?: string }

export function serverPaths(data: string, id: number): ServerPaths {
  if (id === 1) return { root: path.join(data, 'engine-v1'), file: path.join(data, 'server.json') }
  const dir = path.join(data, 'servers', String(id))
  return { dir, root: path.join(dir, 'engine-v1'), file: path.join(dir, 'server.json') }
}

/** The ids in servers.json as read back: whole numbers from 1 to MAX_SERVERS, each once, or server 1 alone. */
export function parseList(data: unknown): number[] {
  const ids = (data as { servers?: unknown } | null)?.servers
  if (!Array.isArray(ids)) return [1]
  const valid = ids.filter(
    (id, index): id is number =>
      Number.isInteger(id) && (id as number) >= 1 && (id as number) <= MAX_SERVERS && ids.indexOf(id) === index
  )
  return valid.length ? valid : [1]
}

function readList(file: string): number[] {
  try {
    return parseList(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch {
    return [1]
  }
}

function writeList(file: string, ids: readonly number[]): void {
  fs.writeFileSync(file + '.tmp', JSON.stringify({ servers: ids }, null, 2) + '\n')
  fs.renameSync(file + '.tmp', file)
}

/** The smallest id no server has. */
export const freeId = (ids: readonly number[]): number => {
  let id = 1
  while (ids.includes(id)) id++
  return id
}

/** A draft from the page, checked: its fields' types and ranges. Names and ports are checked with the settings. */
export function parseDraft(input: unknown): ServerDraft {
  const { name, mode, port, slots } = (input ?? {}) as Partial<Record<keyof ServerDraft, unknown>>
  if (typeof name !== 'string') throw Error('Give the server a name.')
  if (!isGameMode(mode)) throw Error('Choose a game mode.')
  if (typeof port !== 'number' || typeof slots !== 'number') throw Error('Choose a port and the number of players.')
  return { name, mode, port, slots }
}

/** A new server's settings: the defaults, or another server's rules, bots and maps, with the host's choices. */
export function newSettings(base: Settings, draft: ServerDraft): Settings {
  return validate({
    ...base,
    name: draft.name,
    port: draft.port,
    slots: draft.slots,
    amxx: { ...base.amxx, plugins: withMode(base.amxx.plugins, draft.mode) }
  })
}

/** A server's settings with the host's new name, mode, port and players. Everything else stays. */
export const editedSettings = (settings: Settings, draft: ServerDraft): Settings => ({
  ...settings,
  name: draft.name,
  port: draft.port,
  slots: draft.slots,
  amxx: { ...settings.amxx, plugins: withMode(settings.amxx.plugins, draft.mode) }
})

/** A server as the list shows it. */
export function summary(id: number, controller: Controller): FleetServer {
  const settings = controller.settings()
  const state = controller.server.state
  const online = state.status === 'Online'
  return {
    id,
    name: state.name || settings.name,
    mode: modeOf(settings),
    map: state.map || settings.map,
    port: settings.port,
    slots: state.slots || settings.slots,
    status: state.status,
    players: online ? (state.players ?? 0) : 0,
    bots: online ? (state.bots ?? 0) : 0,
    ...(state.status === 'Failed' && state.error ? { error: state.error } : {}),
    listed: online && controller.listing()?.status === 'listed',
    ready: controller.installed() && hasGameData(settings.folder)
  }
}

export type FleetOptions = {
  /** The data volume. */
  data: string
  /** The game data folder every server reads. */
  game: string
  /** The page's port, which no server may take. */
  webPort: number
  /** SteamCMD, where this host can download the game data with it. */
  steam?: readonly string[]
  /** What each server's controller gets from the host, beyond its own folders and what the fleet shares. */
  host: Omit<Host, 'root' | 'file' | 'steam' | 'changed' | 'updates' | 'gameData' | 'portProblem'>
  /** Puts the image's engine in a server's engine folder, as it opens or is added. */
  seed?: (root: string) => void
  /** Called with each server's controller as it opens, and with its id as it is deleted. */
  attach?: (id: number, controller: Controller) => void
  detach?: (id: number) => void
  /** The Steam download, for tests. */
  download?: typeof downloadGame
}

export function createFleet(options: FleetOptions) {
  const { data, game, webPort, host } = options
  const listFile = path.join(data, LIST_FILE)
  /** `servers` with the list's servers when one changes; `refresh` with the whole list; `progress` of a download. */
  const events = new EventEmitter()
  const controllers = new Map<number, Controller>()
  let ids = readList(listFile)
  let closing = false
  let busy = false

  const servers = (): FleetServer[] =>
    ids.flatMap(id => {
      const controller = controllers.get(id)
      return controller ? [summary(id, controller)] : []
    })
  const users = (except?: number): PortUser[] =>
    ids.flatMap(id => {
      const settings = id === except ? undefined : controllers.get(id)?.settings()
      return settings ? [{ name: settings.name, port: settings.port }] : []
    })
  const view = (): Fleet => ({
    servers: servers(),
    max: MAX_SERVERS,
    webPort,
    nextPort:
      nextPort(
        users().map(user => user.port),
        webPort
      ) ?? null,
    gameData: { found: hasGameData(game), steam: gameData.steam, downloading: gameData.downloading() },
    folder: game,
    updates: updates.view()
  })

  /** Every page hears the news: each server's its own snapshot, the list the whole list. */
  const refresh = () => {
    if (closing) return
    for (const controller of controllers.values()) controller.server.emit('refresh', controller.snapshot())
    events.emit('refresh', view())
  }
  const listChanged = () => {
    if (!closing) events.emit('servers', servers())
  }
  const updates = createUpdates({
    file: path.join(data, 'updates.json'),
    version: host.version ?? 'dev',
    install: host.install ?? 'docker',
    url: host.releases,
    changed: refresh
  })
  const gameData = createGameData({
    folder: game,
    steam: options.steam,
    run: options.download,
    progress: value => {
      for (const controller of controllers.values()) controller.server.emit('progress', value)
      events.emit('progress', value)
    },
    changed: refresh
  })

  function open(id: number): Controller {
    const { root, file } = serverPaths(data, id)
    options.seed?.(root)
    const controller: Controller = createController({
      ...host,
      root,
      file,
      steam: options.steam,
      updates,
      gameData,
      portProblem: port => portProblem(port, users(id), webPort),
      changed: () => {
        if (closing) return
        controller.server.emit('refresh', controller.snapshot())
        listChanged()
      }
    })
    controller.server.on('state', listChanged)
    controllers.set(id, controller)
    options.attach?.(id, controller)
    return controller
  }

  function target(input: unknown): Controller {
    const controller = typeof input === 'number' ? controllers.get(input) : undefined
    if (!controller) throw Error('That server is gone. Reload the page.')
    return controller
  }

  /** Runs a change to the list while no other runs, then tells every page. */
  async function change<T>(task: () => T | Promise<T>): Promise<Fleet> {
    if (closing) throw Error('Frag16 Server is stopping.')
    if (busy) throw Error('Wait for the last change to finish.')
    busy = true
    try {
      await task()
    } finally {
      busy = false
    }
    refresh()
    return view()
  }

  function add(input: unknown): void {
    if (ids.length >= MAX_SERVERS) throw Error(`One container runs ${MAX_SERVERS} servers at most.`)
    const draft = parseDraft(input)
    const from = (input as Partial<NewServer>).from ?? null
    const source = from === null ? undefined : target(from)
    const problem = portProblem(draft.port, users(), webPort)
    if (problem) throw Error(problem)
    const settings = { ...newSettings(source?.settings() ?? defaults(), draft), ...host.fixed }
    const plugin = withMode([], draft.mode)
    if (settings.amxx.enabled && plugin.length && !amxx.available(host.bundle, plugin))
      throw Error(`${amxx.catalog.find(entry => entry.id === plugin[0])?.name} is not in this build.`)
    const id = freeId(ids)
    const paths = serverPaths(data, id)
    try {
      fs.mkdirSync(path.dirname(paths.file), { recursive: true })
      fs.writeFileSync(paths.file, JSON.stringify(settings, null, 2), { mode: 0o600 })
      open(id)
      ids = [...ids, id]
      writeList(listFile, ids)
    } catch (error) {
      controllers.get(id)?.close()
      controllers.delete(id)
      ids = ids.filter(other => other !== id)
      remove(paths)
      throw error
    }
  }

  async function edit(input: unknown): Promise<void> {
    const draft = parseDraft(input)
    const controller = target((input as Partial<ServerEdit>).id)
    await controller.handlers.save(editedSettings(controller.settings(), draft))
  }

  function remove({ dir, root, file }: ServerPaths): void {
    if (dir) return fs.rmSync(dir, { recursive: true, force: true })
    fs.rmSync(root, { recursive: true, force: true })
    fs.rmSync(file, { force: true })
  }

  async function erase(input: unknown): Promise<void> {
    const controller = target(input)
    const id = input as number
    if (ids.length === 1) throw Error('Keep at least one server.')
    if (controller.active()) throw Error(`Stop ${controller.settings().name} first.`)
    ids = ids.filter(other => other !== id)
    writeList(listFile, ids)
    controllers.delete(id)
    options.detach?.(id)
    await controller.close()
    remove(serverPaths(data, id))
  }

  const handlers: Record<FleetChannel, (arg: unknown) => unknown> = {
    servers: () => view(),
    addServer: input => change(() => add(input)),
    editServer: input => change(() => edit(input)),
    removeServer: input => change(() => erase(input)),
    startServer: input => target(input).handlers.start(undefined),
    stopServer: input => target(input).handlers.stop(undefined),
    // The first server's console shows the download, as the container's log does.
    downloadGame: async () => {
      const first = controllers.get(ids[0] ?? 1)
      const log = first ? first.server.log.bind(first.server) : () => {}
      try {
        await gameData.download(log)
      } catch (error) {
        log(error instanceof Error ? error.message : String(error), 'error')
        throw error
      }
      return view()
    },
    checkUpdates: () => updates.check(),
    seenUpdates: () => updates.seen()
  }

  for (const id of ids) open(id)
  updates.start()

  return {
    events,
    handlers,
    view,
    ids: () => [...ids],
    get: (id: number) => controllers.get(id),
    /** Stops every server and the download, and resolves once all have ended. */
    close: async () => {
      closing = true
      updates.stop()
      await Promise.allSettled([gameData.close(), ...[...controllers.values()].map(controller => controller.close())])
    }
  }
}

export type FleetInstance = ReturnType<typeof createFleet>
