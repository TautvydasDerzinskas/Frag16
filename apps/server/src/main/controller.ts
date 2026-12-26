// The server controller: settings, downloads and the game server, behind the channels the renderer calls. The Electron
// main process and the web server both drive it. Nothing here loads Electron.
import fs from 'node:fs'
import path from 'node:path'
import {
  type CommonSettings,
  channels,
  type Install,
  type Progress,
  type ServerState,
  type Settings,
  type Snapshot
} from '../shared/types.ts'
import { type GameId, GAMES } from '../shared/games.ts'
import type { AdvertStore } from './advert-store.ts'
import type { Channel, GameControl, Log } from '../games/driver.ts'
import { defaults, lanAddress, saveAndRefresh, saveSettings, validate } from './config.ts'
import type { SharedGameData } from './game-data.ts'
import { driverOf } from './games.ts'
import { renameLegacyFiles } from './legacy.ts'
import { createClientFiles } from './client-files.ts'
import { createDownloads, downloadUrl } from './downloads.ts'
import type { createServices } from './services.ts'
import { playServer } from '../web/play.ts'
import { createGamePort } from './game-port.ts'
import { createPackStore, type PackStore } from './pack-store.ts'
import { createRegistry, statusOf } from './registry.ts'
import { Server } from './server.ts'
import { createUpdates, type UpdateCheck } from './updates.ts'

export type Host = {
  /** The engine folder, which Frag16 Server writes. */
  root: string
  /** The settings file. */
  file: string
  /** What this build ships beside the engine (Counter-Strike's AMX Mod X bundle), where this system has it. */
  bundle: string | null
  /** Frag16's map pack (games/cs16/map-pack.ts), where this build has it. */
  pack?: string | null
  /** Provided by the desktop and Docker entry points. Tests can omit it to stay offline. */
  packFetch?: typeof fetch
  /** One shared download and installed folder across the container. */
  packs?: PackStore
  hasTray: boolean
  /** Game data to use when no settings were saved yet, if that folder exists. */
  defaultFolder?: string
  /** Asks for a game folder. A host without it keeps the folder it starts with. */
  pick?: () => Promise<string | undefined>
  /** SteamCMD (its path, after any interpreter), where this host can download the game data with it. */
  steam?: readonly string[]
  /** Settings this host decides, which saved settings never change. `localAdmin` is Counter-Strike's. */
  fixed?: Partial<Pick<CommonSettings, 'folder' | 'lan' | 'listed'>> & { localAdmin?: boolean }
  /** The game folder this host decides for each game's servers, which comes before `fixed.folder`. */
  folder?: (game: GameId) => string
  /** Called whenever what the host shows about the server outside the window may have changed. */
  changed?: () => void
  /** frag16.com's server list, which a listed server registers with; undefined keeps it off that list. */
  registry?: string
  directDir?: string
  services?: ReturnType<typeof createServices>
  /** This app's version, in the status the list shows and for the version check. */
  version?: string
  /** How this app was installed, which decides how it updates. The desktop app unless said otherwise. */
  install?: Install
  /** GitHub's list of Frag16 Server's releases, which the version check reads; undefined checks nothing. */
  releases?: string
  /** A version check the host shares between servers, which it starts and stops. Without it the server runs its own. */
  updates?: UpdateCheck
  /** A game's own files where the host shares them between its servers, with one download for all of them. */
  gameData?: (game: GameId) => SharedGameData
  /** Why another server keeps this one from taking `port`, when one does. */
  portProblem?: (port: number) => string | undefined
  /** The advertisement pictures hosts uploaded, which servers of one host share. Without it, a folder beside the settings. */
  adverts?: AdvertStore
  /** The address players reach this host at, an IP address or a name, where the host knows it better than Frag16. */
  address?: string
}

export type { Channel }
export type Controller = ReturnType<typeof createController>

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** The common settings that only a stopped server takes. */
const STARTUP = ['folder', 'port', 'lan', 'listed', 'slots', 'map'] as const

export function createController(host: Host) {
  const { root, file, bundle } = host
  const packs =
    host.packs ??
    createPackStore(path.dirname(file), host.pack ?? null, host.packFetch, () => {
      if (!closing) server.emit('refresh', snapshot())
    })
  let mounted: string | null | undefined
  const pack = (): string | null => (mounted === undefined ? packs.current() : mounted)
  renameLegacyFiles(root)
  let settings: Settings = defaults()
  const server = new Server(next => control.plan(next), pack)
  /** The settings as the file had them and as they were checked, when it had any. */
  let read: { previous: Record<string, unknown>; checked: Settings } | undefined
  try {
    if (fs.existsSync(file)) {
      const previous: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
      settings = validate(previous, pack())
      read = { previous: (previous ?? {}) as Record<string, unknown>, checked: settings }
    } else if (host.defaultFolder && fs.existsSync(host.defaultFolder)) {
      settings.folder = host.defaultFolder
    }
  } catch {
    server.log('Could not read settings. Using defaults.', 'error')
  }
  // A server keeps the game its settings name. Everything this controller knows of the game, it asks these two.
  const driver = driverOf(settings.game)
  /** What the host decides of this server's settings. */
  const fixed = { ...host.fixed, ...(host.folder ? { folder: host.folder(settings.game) } : {}) }
  const sharedData = host.gameData?.(settings.game)
  settings = { ...settings, ...fixed }
  const control: GameControl<Settings> = driver.control({
    root,
    bundle,
    pack,
    dir: path.dirname(file),
    server,
    settings: () => settings,
    fixed,
    adverts: host.adverts,
    save: next => (settings = saveAndRefresh(file, root, next, !!server.run, pack())),
    snapshot: () => snapshot(),
    changed: () => changed(),
    download: task => download(task)
  })
  let installation: Promise<void> | null = null
  let abort: AbortController | undefined
  let selectedFolder: string | undefined
  let gameDownload = false
  let closing = false

  const changed = () => {
    if (!closing) host.changed?.()
  }
  // A listed server goes on frag16.com's list while it's online. The window hears how that went with the snapshot.
  const registry = createRegistry({
    url: host.registry,
    log: server.log.bind(server),
    changed: () => {
      updateDownloads()
      if (!closing) server.emit('refresh', snapshot())
    }
  })
  const shared = host.services
  const registration = () => shared?.registration(running().port) ?? {}
  const status = () => {
    const value = statusOf(server.state, running(), host.version ?? 'dev')
    return value && { ...value, ...registration() }
  }
  const served = (folder = pack()) => control.served(folder)
  const downloads = (folder: string | null) => {
    const { own, packFiles } = served(folder)
    return createDownloads([own, ...(packFiles ? [packFiles] : [])])
  }
  const clientFiles = () => createClientFiles(served().own, () => served().pack)
  let files = downloads(pack())
  let ownFiles = clientFiles()
  const routes = {
    status,
    file: (pathname: string) => files(pathname),
    files: () => (status() ? ownFiles() : undefined)
  }
  const gamePort = createGamePort(routes)
  /** The settings the engine runs with, which saved ones change only at its next start. */
  const running = () => server.run?.settings ?? settings
  // A container's own network address isn't one players reach.
  const lan = () => (host.install === 'docker' ? undefined : lanAddress())
  const updateDownloads = () =>
    server.downloadFrom(
      downloadUrl(running(), { public: registry.address(), lan: lan(), host: host.address, servicePort: shared?.port })
    )
  /** This controller’s game on the shared listener. */
  let serving: number | undefined
  async function serve({ port, lan, listed }: Settings): Promise<void> {
    serving = port
    const { own, packFiles } = served()
    const context =
      host.directDir && listed && host.registry
        ? {
            dir: host.directDir,
            game: running().folder,
            server: own,
            pack: packFiles,
            running: () => playServer({ state: server.state, settings: running() })
          }
        : undefined
    const bind = lan ? '0.0.0.0' : '127.0.0.1'
    const open = shared
      ? await shared.attach(port, bind, routes, context, registry.refresh, host.install === 'docker').then(
          () => true,
          () => false
        )
      : await gamePort.open(port, bind)
    if (serving !== port) return
    if (!open) {
      const tcp = shared?.port ?? port
      server.log(`TCP port ${tcp} is in use, so players' games download maps from the server slowly.`, 'error')
      if (listed) await registry.blocked(tcp)
      return
    }
    if ((context || host.install === 'docker') && shared && !shared.available(port))
      server.log(`Web play is unavailable. Check UDP port ${shared.port} and the server installation.`, 'error')
    updateDownloads()
    if (listed) await registry.online(port, registration)
  }
  function stopServing() {
    const port = serving
    serving = undefined
    if (!shared) return gamePort.close()
    return port !== undefined ? shared.detach(port) : shared.finished()
  }
  // The version check keeps GitHub's last answer beside the settings, and tells the window when it has a new one.
  const updates =
    host.updates ??
    createUpdates({
      file: path.join(path.dirname(file), 'updates.json'),
      version: host.version ?? 'dev',
      install: host.install ?? 'desktop',
      url: host.releases,
      changed: () => {
        if (!closing) server.emit('refresh', snapshot())
      }
    })
  server.on('state', (state: ServerState) => {
    if (state.status === 'Starting') {
      mounted = packs.mount()
      files = downloads(mounted)
      ownFiles = clientFiles()
    }
    if ((state.status === 'Offline' || state.status === 'Failed') && mounted !== undefined) {
      const previous = mounted
      mounted = undefined
      packs.release(previous)
    }
    if (state.status === 'Online') {
      if (serving !== running().port) void serve(running())
    } else if (state.status === 'Offline' || state.status === 'Stopping' || state.status === 'Failed') {
      void registry.offline()
      void stopServing()
    }
    control.state?.(state)
  })
  const address = () => ((settings.lan && lanAddress()) || '127.0.0.1') + ':' + settings.port
  const snapshot = (): Snapshot =>
    ({
      servicePort: shared?.port,
      settings,
      maps: control.maps(settings),
      mapPack: packs.view(pack()),
      installed: driver.runtime.installed(root),
      engineOutdated: driver.runtime.outdated(root),
      address: address(),
      state: server.state,
      logs: server.logs,
      hasTray: host.hasTray,
      gameData: {
        found: driver.hasData(settings.folder),
        steam: sharedData?.steam ?? driver.canDownload(host.steam),
        downloading: sharedData?.downloading() ?? gameDownload
      },
      listing: registry.listing(),
      updates: updates.view(),
      ...control.view()
    }) as Snapshot
  // Downloads report their progress as the server's `progress` event, which the hosts pass on with its others.
  const progress = (value: Progress | null) => {
    server.emit('progress', value)
  }

  function requireIdle() {
    if (server.run || installation || closing || sharedData?.downloading())
      throw Error('Wait for the current operation to finish.')
  }

  function start() {
    requireIdle()
    if (settings.port === shared?.port)
      throw Error('Choose a different game port. This port is reserved for web play and downloads.')
    return server.start(settings)
  }

  function load() {
    if (read && control.loaded?.(read.previous, read.checked)) {
      try {
        saveSettings(file, read.checked, pack())
      } catch (error) {
        server.log('Could not save the settings as this version keeps them. ' + message(error), 'error')
      }
    }
    const { engine, runtime } = driver
    server.log('Frag16 Server initialized.')
    server.log(
      runtime.installed(root) ? `${engine} engine installed.` : `Install the ${engine} engine under Game files.`
    )
    if (runtime.outdated(root)) server.log('An engine update is ready under Game files.')
    try {
      control.checkMap(settings, settings.map)
      server.log(`${GAMES[settings.game].name} game files found.`, 'success')
      if (runtime.installed(root)) server.log('Ready to start your server.')
    } catch (e) {
      server.log(message(e))
    }
  }

  /** Checks the server has its map's files, and those of its rotation's maps when it rotates. */
  function checkMaps(next: Settings): void {
    control.checkMap(next, next.map)
    if (next.rotate) for (const entry of next.pool) control.checkMap(next, entry.map)
  }

  /** Runs a download while nothing else runs, and logs a failure as well as returning it. */
  async function download(task: (root: string, log: Log, signal: AbortSignal) => Promise<void>): Promise<Snapshot> {
    requireIdle()
    abort = new AbortController()
    installation = task(root, server.log.bind(server), abort.signal)
    changed()
    try {
      await installation
      return snapshot()
    } catch (error) {
      server.log(message(error), 'error')
      throw error
    } finally {
      installation = null
      changed()
    }
  }

  const common: Partial<Record<Channel, (arg: unknown) => unknown>> = {
    snapshot,
    browse: async () => {
      requireIdle()
      if (!host.pick) throw Error('This server keeps its game data where it started.')
      const folder = await host.pick()
      if (folder) selectedFolder = folder
      return folder
    },
    save: input => {
      if (server.state.status !== 'Online') requireIdle()
      const checked = validate(input, pack())
      if (checked.game !== settings.game) throw Error('A server keeps its game. Add a server for another one.')
      const clash = checked.port === settings.port ? undefined : host.portProblem?.(checked.port)
      if (checked.port === shared?.port) throw Error('This port is reserved for web play and downloads.')
      if (clash) throw Error(clash)
      const next: Settings = { ...control.incoming(checked, input), ...fixed }
      if (
        server.run &&
        (STARTUP.some(key => settings[key] !== next[key]) ||
          JSON.stringify(control.startup(settings)) !== JSON.stringify(control.startup(next)))
      ) {
        throw Error('Stop the server to change startup settings.')
      }
      control.check(next)
      if (next.folder !== settings.folder && next.folder !== selectedFolder)
        throw Error('Use Browse to choose game data.')
      if (next.folder) checkMaps(next)
      settings = saveAndRefresh(file, root, next, !!server.run, pack())
      control.saved?.()
      if (server.run) server.configure(settings)
      else server.update('Offline')
      server.log('Server settings saved.', 'success')
      changed()
      return snapshot()
    },
    install: () => (driver.runtime.installed(root) ? snapshot() : download(driver.runtime.install)),
    updateEngine: () => (driver.runtime.outdated(root) ? download(driver.runtime.update) : snapshot()),
    refreshMaps: async () => {
      await packs.refresh()
      return snapshot()
    },
    downloadGame: async () => {
      const shared = sharedData
      if (shared) {
        if (driver.hasData(settings.folder)) return snapshot()
        if (server.run || installation || closing) throw Error('Wait for the current operation to finish.')
        try {
          await shared.download(server.log.bind(server))
        } catch (error) {
          server.log(message(error), 'error')
          throw error
        }
        if (driver.runtime.installed(root)) server.log('Ready to start your server.')
        return snapshot()
      }
      const steam = host.steam
      if (!driver.canDownload(steam)) throw Error(driver.noDownload)
      if (driver.hasData(settings.folder)) return snapshot()
      requireIdle()
      gameDownload = true
      try {
        const result = await download((_root, log, signal) =>
          driver.download(steam, settings.folder, log, signal, progress)
        )
        if (driver.runtime.installed(root)) server.log('Ready to start your server.')
        return { ...result, gameData: { ...result.gameData, downloading: false } }
      } finally {
        gameDownload = false
      }
    },
    start,
    stop: () => server.stop(),
    changeMap: map => server.changeMap(String(map)),
    command: text => server.command(text),
    checkUpdates: () => updates.check(),
    seenUpdates: () => updates.seen(),
    clear: () => {
      server.logs = []
    },
    /** The text to copy: the host puts it on its clipboard. */
    copy: kind =>
      kind === 'address'
        ? address()
        : server.logs.map(entry => new Date(entry.time).toLocaleTimeString() + '  ' + entry.message).join('\n')
  }

  /** Every call a page makes: the common ones, the game's own, and a refusal for those of other games. */
  const handlers = Object.fromEntries(
    channels.map(name => [
      name,
      common[name] ??
        control.handlers[name] ??
        (() => {
          throw Error(`${GAMES[settings.game].name} servers have no ${name}.`)
        })
    ])
  ) as Record<Channel, (arg: unknown) => unknown>

  load()
  if (!host.updates) updates.start()
  if (!host.packs) packs.start()

  return {
    server,
    handlers,
    pack,
    snapshot,
    address,
    settings: () => settings,
    /** Its place on frag16.com's list while it's online and listed. */
    listing: () => registry.listing(),
    installed: () => driver.runtime.installed(root),
    installing: () => !!installation,
    /** A download or the game server is running. */
    active: () => !!(server.run || installation || (!host.packs && packs.view().downloading)),
    /** Starts the server unless something else runs; for menus outside the window. */
    startIfIdle: () => {
      if (!server.run && !installation && !closing) void start()
    },
    /** Refuses new work, stops a download and the server, and resolves once both have ended. */
    close: async () => {
      closing = true
      if (!host.updates) updates.stop()
      abort?.abort()
      await Promise.allSettled([installation, server.stop(), host.packs ? undefined : packs.close()])
      await Promise.all([registry.offline(), stopServing()])
    }
  }
}
