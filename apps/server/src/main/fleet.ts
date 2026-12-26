// The servers one Docker container runs (design/multi-server.html, option A): a controller each, with its own engine
// folder and settings file, sharing the version check and, with the other servers of its game, the game's own files
// and their download. Server 1 keeps the paths a single server always had, so a volume from before has it where it
// was; each added server has a folder in servers/.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { GAME_IDS, type GameId, isGameId, modeOf, withMode } from '../shared/games.ts'
import { isGameMode } from '../shared/modes.ts'
import { nextPort, portProblem, type PortUser } from '../shared/ports.ts'
import type {
  Fleet,
  FleetServer,
  fleetChannels,
  NewServer,
  ServerDraft,
  ServerEdit,
  ServerStatus,
  Settings,
  SharedFiles
} from '../shared/types.ts'
import { createAdvertStore } from './advert-store.ts'
import { defaults, validate } from './config.ts'
import { type Controller, createController, type Host } from './controller.ts'
import { createPackStore } from './pack-store.ts'
import { createGameData, type SharedGameData } from './game-data.ts'
import { driverOf } from './games.ts'
import type { GameDriver } from '../games/driver.ts'
import { createUpdates } from './updates.ts'

/** The most servers one container runs: as many as frag16.com lists from one address. */
export const MAX_SERVERS = 8
/** The list of servers, by id, in the order the page shows them, and which of them are running. */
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

/** The running servers in servers.json as read back: servers on the list, in its order. */
export function parseRunning(data: unknown, ids: readonly number[]): number[] {
  const running = (data as { running?: unknown } | null)?.running
  return Array.isArray(running) ? ids.filter(id => running.includes(id)) : []
}

/** servers.json: the servers, and those running now, or when the container last stopped. */
type List = { ids: number[]; running: number[] }

function readList(file: string): List {
  try {
    const data: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
    const ids = parseList(data)
    return { ids, running: parseRunning(data, ids) }
  } catch {
    return { ids: [1], running: [] }
  }
}

function writeList(file: string, { ids, running }: List): void {
  fs.writeFileSync(file + '.tmp', JSON.stringify({ servers: ids, running }, null, 2) + '\n')
  fs.renameSync(file + '.tmp', file)
}

/** Running in any form: starting, online, not answering or stopping. */
const isRunning = (status: ServerStatus): boolean => status !== 'Offline' && status !== 'Failed'

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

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

/**
 * A new server's settings: the defaults, or another server's rules, bots and maps, with the host's choices. Maps the
 * chosen mode doesn't offer give way to its own (validate).
 */
export function newSettings(base: Settings, draft: ServerDraft, pack: string | null = null): Settings {
  return validate({ ...withMode(base, draft.mode), name: draft.name, port: draft.port, slots: draft.slots }, pack)
}

/** A server's settings with the host's new name, mode, port and players. Everything else stays. */
export const editedSettings = (settings: Settings, draft: ServerDraft): Settings => ({
  ...withMode(settings, draft.mode),
  name: draft.name,
  port: draft.port,
  slots: draft.slots
})

/** A server as the list shows it. */
export function summary(id: number, controller: Controller): FleetServer {
  const settings = controller.settings()
  const state = controller.server.state
  const online = state.status === 'Online'
  return {
    id,
    name: state.name || settings.name,
    game: settings.game,
    mode: modeOf(settings),
    map: state.map || settings.map,
    port: settings.port,
    slots: state.slots || settings.slots,
    status: state.status,
    players: online ? (state.players ?? 0) : 0,
    bots: online ? (state.bots ?? 0) : 0,
    ...(state.status === 'Failed' && state.error ? { error: state.error } : {}),
    listed: online && controller.listing()?.status === 'listed',
    ready: controller.installed() && driverOf(settings.game).hasData(settings.folder)
  }
}

export type FleetOptions = {
  /** The data volume. */
  data: string
  /** The folder each game's servers read its own files from: one a game, so they download once for all of them. */
  folder: (game: GameId) => string
  /** The page's port, which no server may take. */
  webPort: number
  /** SteamCMD, where this host can download the game data with it. */
  steam?: readonly string[]
  /** What each server's controller gets from the host, beyond its own folders and what the fleet shares. */
  host: Omit<Host, 'root' | 'file' | 'steam' | 'changed' | 'updates' | 'gameData' | 'folder' | 'packs' | 'portProblem'>
  /** Puts the image's engine in a server's engine folder, as it opens or is added. */
  seed?: (root: string) => void
  /** Called with each server's controller as it opens, and with its id as it is deleted. */
  attach?: (id: number, controller: Controller) => void
  detach?: (id: number) => void
  /** The download of a game's files, for tests. */
  download?: GameDriver['download']
}

export function createFleet(options: FleetOptions) {
  const { data, folder, webPort, host } = options
  const listFile = path.join(data, LIST_FILE)
  /** `servers` with the list's servers when one changes; `refresh` with the whole list; `progress` of a download. */
  const events = new EventEmitter()
  const controllers = new Map<number, Controller>()
  // One folder of advertisement pictures for every server, so each keeps the picture it uses.
  const adverts = createAdvertStore(path.join(data, 'adverts'), () =>
    [...controllers.values()].flatMap(controller => {
      const settings = controller.settings()
      return driverOf(settings.game).pictures?.(settings) ?? []
    })
  )
  const list = readList(listFile)
  let ids = list.ids
  /** The servers running now, or when the container last stopped: they start again with it. */
  const running = new Set(list.running)
  let closing = false
  let busy = false
  const save = () => writeList(listFile, { ids, running: ids.filter(id => running.has(id)) })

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
    servicePort: host.services?.port,
    nextPort:
      nextPort(
        users().map(user => user.port),
        webPort,
        undefined,
        host.services?.port
      ) ?? null,
    mapPack: packs.view(),
    gameData: Object.fromEntries(GAME_IDS.map(game => [game, files(game)])) as Record<GameId, SharedFiles>,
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
  const packs = createPackStore(data, host.pack ?? null, host.packFetch, refresh)
  /** The servers of a game: they hear of its files' download, which the others have no part in. */
  const serversOf = (game: GameId): Controller[] =>
    [...controllers.values()].filter(controller => controller.settings().game === game)
  /** Each game's own files: one folder and one download for every server of the game. */
  const gameData = new Map<GameId, SharedGameData>(
    GAME_IDS.map(game => [
      game,
      createGameData({
        driver: driverOf(game),
        folder: folder(game),
        steam: options.steam,
        run: options.download,
        progress: value => {
          for (const controller of serversOf(game)) controller.server.emit('progress', value)
          events.emit('progress', value)
        },
        changed: refresh
      })
    ])
  )
  const dataOf = (game: GameId): SharedGameData => {
    const shared = gameData.get(game)
    if (!shared) throw Error('Choose a game this version of Frag16 Server runs.')
    return shared
  }
  const files = (game: GameId): SharedFiles => {
    const shared = dataOf(game)
    return {
      found: driverOf(game).hasData(folder(game)),
      steam: shared.steam,
      downloading: shared.downloading(),
      folder: folder(game)
    }
  }

  /**
   * Keeps servers.json's running servers as they are, so a container that stops, even without warning, starts those
   * again. Stopping them as it closes changes nothing.
   */
  function track(id: number, controller: Controller): void {
    if (closing || isRunning(controller.server.state.status) === running.has(id)) return
    if (running.has(id)) running.delete(id)
    else running.add(id)
    try {
      save()
    } catch (error) {
      controller.server.log(`Could not note in ${LIST_FILE} whether this server runs. ${message(error)}`, 'error')
    }
  }

  function open(id: number): Controller {
    const { root, file } = serverPaths(data, id)
    options.seed?.(root)
    const controller: Controller = createController({
      ...host,
      root,
      file,
      steam: options.steam,
      updates,
      gameData: dataOf,
      folder,
      packs,
      adverts,
      portProblem: port => portProblem(port, users(id), webPort, host.services?.port),
      changed: () => {
        if (closing) return
        controller.server.emit('refresh', controller.snapshot())
        listChanged()
      }
    })
    controller.server.on('state', () => {
      track(id, controller)
      listChanged()
    })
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
    const problem = portProblem(draft.port, users(), webPort, host.services?.port)
    if (problem) throw Error(problem)
    // A server made from the defaults starts on its mode's maps: a Zombie Plague server on zm_ maps.
    const made = newSettings(source?.settings() ?? defaults(draft.mode), draft, packs.current())
    const settings = { ...made, ...host.fixed, folder: folder(made.game) }
    const unfit = driverOf(settings.game).problem?.(settings, host.bundle)
    if (unfit) throw Error(unfit)
    const id = freeId(ids)
    const paths = serverPaths(data, id)
    try {
      fs.mkdirSync(path.dirname(paths.file), { recursive: true })
      fs.writeFileSync(paths.file, JSON.stringify(settings, null, 2), { mode: 0o600 })
      open(id)
      ids = [...ids, id]
      save()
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
    running.delete(id)
    save()
    controllers.delete(id)
    options.detach?.(id)
    await controller.close()
    remove(serverPaths(data, id))
    adverts.clean()
  }

  const handlers: Record<FleetChannel, (arg: unknown) => unknown> = {
    servers: () => view(),
    addServer: input => change(() => add(input)),
    editServer: input => change(() => edit(input)),
    removeServer: input => change(() => erase(input)),
    startServer: input => target(input).handlers.start(undefined),
    stopServer: input => target(input).handlers.stop(undefined),
    // The console of the game's first server shows the download, as the container's log does.
    downloadGame: async input => {
      if (!isGameId(input)) throw Error('Choose a game this version of Frag16 Server runs.')
      const first = serversOf(input)[0]
      const log = first ? first.server.log.bind(first.server) : () => {}
      try {
        await dataOf(input).download(log)
      } catch (error) {
        log(message(error), 'error')
        throw error
      }
      return view()
    },
    refreshMaps: async () => {
      await packs.refresh()
      return view()
    },
    checkUpdates: () => updates.check(),
    seenUpdates: () => updates.seen()
  }

  /** Starts the servers that were running when the container last stopped, and resolves once each has started. */
  async function resume(): Promise<void> {
    await Promise.all(
      ids
        .filter(id => running.has(id))
        .map(async id => {
          const controller = controllers.get(id)
          if (!controller) return
          controller.server.log('Starting again: it was running when Frag16 Server stopped.')
          try {
            await controller.handlers.start(undefined)
          } catch (error) {
            controller.server.log(message(error), 'error')
          }
        })
    )
  }

  for (const id of ids) open(id)
  updates.start()
  packs.start()

  return {
    events,
    handlers,
    view,
    ids: () => [...ids],
    get: (id: number) => controllers.get(id),
    resume,
    /** Stops every server and the download, and resolves once all have ended. */
    close: async () => {
      closing = true
      updates.stop()
      await Promise.allSettled([
        ...[...gameData.values()].map(shared => shared.close()),
        packs.close(),
        ...[...controllers.values()].map(controller => controller.close())
      ])
    }
  }
}

export type FleetInstance = ReturnType<typeof createFleet>
