// The server controller: settings, downloads and the game server, behind the channels the renderer calls. The Electron
// main process and the web server both drive it. Nothing here loads Electron.
import fs from 'node:fs'
import path from 'node:path'
import {
  type AdvertImage,
  type AdvertPictureInfo,
  type channels,
  type Install,
  type Progress,
  type ServerState,
  type Settings,
  type Snapshot
} from '../shared/types.ts'
import { mapsFor } from '../shared/maps.ts'
import { modeOf } from '../shared/games.ts'
import { type AdvertStore, createAdvertStore } from './advert-store.ts'
import { bundleSpots, advertSprite } from './advert.ts'
import { checkImage, imageToSprite, AdvertImageError } from '../shared/advert-image.ts'
import { describeSprite, fromBase64, pictureOf } from '../shared/advert-picture.ts'
import * as admins from './admins.ts'
import * as amxx from './amxx.ts'
import { defaults, lanAddress, saveAndRefresh, saveSettings, validate } from './config.ts'
import { NO_STEAM, type SharedGameData } from './game-data.ts'
import { driverOf } from './games.ts'
import { checkData, checkMaps } from '../games/cs16/launch.ts'
import { adminCommand, setLocalAdmin } from '../games/cs16/run.ts'
import { hostsKeeper } from './local-host.ts'
import { renameLegacyFiles } from './legacy.ts'
import { createClientFiles } from './client-files.ts'
import { createDownloads, downloadUrl } from './downloads.ts'
import type { createServices } from './services.ts'
import { playServer } from '../web/play.ts'
import { createGamePort } from './game-port.ts'
import { createPackStore, type PackStore } from './pack-store.ts'
import { extraMaps, PACK_FILES, runnable } from './map-pack.ts'
import { createRegistry, statusOf } from './registry.ts'
import { botsInstalled, install, installBots, installed, outdated, updateEngine } from './runtime.ts'
import { Server } from './server.ts'
import { downloadGame } from '../games/cs16/steam.ts'
import { createUpdates, type UpdateCheck } from './updates.ts'

export type Host = {
  /** The engine folder, which Frag16 Server writes. */
  root: string
  /** The settings file. */
  file: string
  /** The AMX Mod X bundle, where this system has one. */
  bundle: string | null
  /** Frag16's map pack (main/map-pack.ts), where this build has it. */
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
  /** Settings this host decides, which saved settings never change. */
  fixed?: Partial<Pick<Settings, 'folder' | 'lan' | 'listed' | 'localAdmin'>>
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
  /** Game data the host shares between servers, with one download for all of them. */
  gameData?: SharedGameData
  /** Why another server keeps this one from taking `port`, when one does. */
  portProblem?: (port: number) => string | undefined
  /** The advertisement pictures hosts uploaded, which servers of one host share. Without it, a folder beside the settings. */
  adverts?: AdvertStore
  /** The address players reach this host at, an IP address or a name, where the host knows it better than Frag16. */
  address?: string
}

export type Channel = (typeof channels)[number]
export type Controller = ReturnType<typeof createController>

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Waits until `read` gives something other than `before`, checking every 50 ms for up to `limit` ms. */
export async function changeOf(read: () => number, before: number, limit = 1500): Promise<boolean> {
  for (let waited = 0; waited < limit; waited += 50) {
    if (read() !== before) return true
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  return read() !== before
}

/** Why AMX Mod X settings can't run with this bundle, if they can't: it lacks AMX Mod X or a chosen plugin. */
export function pluginProblem(bundle: string | null, { amxx: settings }: Pick<Settings, 'amxx'>): string | undefined {
  if (!settings.enabled) return undefined
  if (!amxx.available(bundle)) return 'AMX Mod X is unavailable in this build.'
  const missing = amxx.unavailable(bundle, settings.plugins)
  return missing && `${missing.name} is not in this build yet.`
}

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
  const pictures =
    host.adverts ??
    createAdvertStore(path.join(path.dirname(file), 'adverts'), () => [pictureOf(settings.amxx.options)])
  const server = new Server(next => driverOf(next.game).plan(next, root, bundle, pack(), pictures), pack)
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
  const gameFolder = path.join(root, 'cstrike')
  const downloads = (folder: string | null) =>
    createDownloads([gameFolder, ...(folder ? [path.join(folder, PACK_FILES)] : [])])
  let files = downloads(pack())
  let ownFiles = createClientFiles(gameFolder, pack)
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
    const folder = pack()
    const context =
      host.directDir && listed && host.registry
        ? {
            dir: host.directDir,
            game: running().folder,
            server: gameFolder,
            pack: folder ? path.join(folder, PACK_FILES) : undefined,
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
  const hosts = hostsKeeper(root)
  server.on('state', (state: ServerState) => {
    if (state.status === 'Starting') {
      mounted = packs.mount()
      files = downloads(mounted)
      ownFiles = createClientFiles(gameFolder, pack)
    }
    if ((state.status === 'Offline' || state.status === 'Failed') && mounted !== undefined) {
      const previous = mounted
      mounted = undefined
      packs.release(previous)
    }
    if (state.status === 'Online') {
      if (serving !== running().port) void serve(running())
      // The network can change while the server runs, and this computer's old address go to someone else's.
      if (settings.localAdmin && state.amxxLoaded) {
        try {
          hosts.refresh()
        } catch (error) {
          server.log("Could not update this computer's addresses for the admin plugin. " + message(error), 'error')
        }
      }
    } else if (state.status === 'Offline' || state.status === 'Stopping' || state.status === 'Failed') {
      void registry.offline()
      void stopServing()
    }
  })
  const address = () => ((settings.lan && lanAddress()) || '127.0.0.1') + ':' + settings.port
  let spotMaps: number | undefined
  /** How many maps the bundle has advertisement spots for, read once: the bundle doesn't change while running. */
  const advertMaps = (): number | undefined => {
    if (spotMaps === undefined && bundle) {
      try {
        spotMaps = [...bundleSpots(bundle)].filter(([, list]) => list.length).length
      } catch {
        return undefined
      }
    }
    return spotMaps
  }
  const snapshot = (): Snapshot => ({
    servicePort: shared?.port,
    settings,
    maps: runnable(mapsFor(modeOf(settings), extraMaps(pack())), pack()),
    mapPack: packs.view(pack()),
    catalog: amxx.catalog,
    amxxAvailable: amxx.available(bundle),
    gamedataMismatch: amxx.gamedataMismatch(root, bundle),
    installed: installed(root),
    engineOutdated: outdated(root),
    botsInstalled: botsInstalled(root),
    address: address(),
    state: server.state,
    logs: server.logs,
    hasTray: host.hasTray,
    gameData: {
      found: driverOf(settings.game).hasData(settings.folder),
      steam: host.gameData?.steam ?? !!host.steam,
      downloading: host.gameData?.downloading() ?? gameDownload
    },
    listing: registry.listing(),
    updates: updates.view(),
    advertMaps: advertMaps()
  })
  // Downloads report their progress as the server's `progress` event, which the hosts pass on with its others.
  const progress = (value: Progress | null) => {
    server.emit('progress', value)
  }

  function requireIdle() {
    if (server.run || installation || closing || host.gameData?.downloading())
      throw Error('Wait for the current operation to finish.')
  }

  function start() {
    requireIdle()
    if (settings.port === shared?.port)
      throw Error('Choose a different game port. This port is reserved for web play and downloads.')
    return server.start(settings)
  }

  function load() {
    try {
      if (fs.existsSync(file)) {
        const previous = JSON.parse(fs.readFileSync(file, 'utf8'))
        settings = validate(previous, pack())
        if (amxx.supported && JSON.stringify(previous.amxx) !== JSON.stringify(settings.amxx)) {
          try {
            saveSettings(file, settings, pack())
          } catch (error) {
            server.log('Could not persist the plugin upgrade. ' + message(error), 'error')
          }
        }
      } else if (host.defaultFolder && fs.existsSync(host.defaultFolder)) {
        settings.folder = host.defaultFolder
      }
    } catch {
      server.log('Could not read settings. Using defaults.', 'error')
    }
    settings = { ...settings, ...host.fixed }
    server.log('Frag16 Server initialized.')
    server.log(installed(root) ? 'Xash3D engine installed.' : 'Install the Xash3D engine under Game files.')
    if (outdated(root)) server.log('An engine update is ready under Game files.')
    try {
      checkData(settings.folder, settings.map, pack())
      server.log('Counter-Strike 1.6 game files found.', 'success')
      if (installed(root)) server.log('Ready to start your server.')
    } catch (e) {
      server.log(message(e))
    }
  }

  /** Runs a download while nothing else runs, and logs a failure as well as returning it. */
  async function download(
    task: (root: string, log: Parameters<typeof install>[1], signal: AbortSignal) => Promise<void>
  ): Promise<Snapshot> {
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

  /** Turns a picture the page fitted into a sprite, stores it and returns what it looks like. */
  function storePicture(input: unknown): AdvertPictureInfo {
    const data = input as Partial<AdvertImage> | null
    if (typeof data?.data !== 'string') throw new AdvertImageError('The picture needs raw RGBA bytes.')
    let bytes: Uint8Array
    try {
      bytes = fromBase64(data.data)
    } catch {
      throw new AdvertImageError('The picture is not valid.')
    }
    const image = checkImage({ width: data.width, height: data.height, data: bytes })
    const sprite = imageToSprite(image, { dither: data.dither === true })
    return describeSprite(sprite.bytes, pictures.save(sprite.bytes))
  }

  /** A stored picture, or the built-in one for ''. */
  function previewPicture(hash: unknown): AdvertPictureInfo {
    if (hash === '' || hash === undefined) {
      if (!bundle) throw Error('The built-in picture is unavailable in this build.')
      return describeSprite(new Uint8Array(fs.readFileSync(path.join(bundle, advertSprite))))
    }
    const bytes = typeof hash === 'string' ? pictures.read(hash) : undefined
    if (!bytes) throw Error('That picture is no longer stored. Upload it again.')
    return describeSprite(bytes, String(hash))
  }

  const handlers: Record<Channel, (arg: unknown) => unknown> = {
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
      // The Admins section's switch saves this one (localAdmin), so a form with an older value must not undo it.
      const next = { ...validate(input, pack()), localAdmin: settings.localAdmin, ...host.fixed }
      const clash = next.port === settings.port ? undefined : host.portProblem?.(next.port)
      if (next.port === shared?.port) throw Error('This port is reserved for web play and downloads.')
      if (clash) throw Error(clash)
      const data = input as Partial<Settings>
      if (
        amxx.supported &&
        (!data.amxx?.enabled ||
          amxx.required.some(
            id =>
              // A mode change may remove a locked plugin or restore one absent from the previous form.
              settings.amxx.plugins.includes(id) && next.amxx.plugins.includes(id) && !data.amxx?.plugins.includes(id)
          ))
      ) {
        throw Error('AMX Mod X and all locked plugins are required on this server.')
      }
      if (
        server.run &&
        ((['folder', 'port', 'lan', 'listed', 'slots', 'map'] as const).some(key => settings[key] !== next[key]) ||
          JSON.stringify(settings.amxx) !== JSON.stringify(next.amxx))
      ) {
        throw Error('Stop the server to change startup settings.')
      }
      const picture = pictureOf(next.amxx.options)
      if (picture && !pictures.has(picture)) throw Error('That picture is no longer stored. Upload it again.')
      const plugins = pluginProblem(bundle, next)
      if (plugins) throw Error(plugins)
      if (next.folder !== settings.folder && next.folder !== selectedFolder)
        throw Error('Use Browse to choose game data.')
      if (next.folder) checkMaps(next, pack())
      if (next.bots.enabled && !botsInstalled(root)) throw Error('Download YaPB to add bots.')
      settings = saveAndRefresh(file, root, next, !!server.run, pack())
      pictures.clean()
      if (server.run) server.configure(settings)
      else server.update('Offline')
      server.log('Server settings saved.', 'success')
      changed()
      return snapshot()
    },
    install: () => (installed(root) ? snapshot() : download(install)),
    updateEngine: () => (outdated(root) ? download(updateEngine) : snapshot()),
    installBots: () => (botsInstalled(root) ? snapshot() : download(installBots)),
    refreshMaps: async () => {
      await packs.refresh()
      return snapshot()
    },
    downloadGame: async () => {
      const shared = host.gameData
      if (shared) {
        if (driverOf(settings.game).hasData(settings.folder)) return snapshot()
        if (server.run || installation || closing) throw Error('Wait for the current operation to finish.')
        try {
          await shared.download(server.log.bind(server))
        } catch (error) {
          server.log(message(error), 'error')
          throw error
        }
        if (installed(root)) server.log('Ready to start your server.')
        return snapshot()
      }
      const steam = host.steam
      if (!steam) throw Error(NO_STEAM)
      if (driverOf(settings.game).hasData(settings.folder)) return snapshot()
      requireIdle()
      gameDownload = true
      try {
        const result = await download((_root, log, signal) =>
          downloadGame(steam, settings.folder, log, signal, progress)
        )
        if (installed(root)) server.log('Ready to start your server.')
        return { ...result, gameData: { ...result.gameData, downloading: false } }
      } finally {
        gameDownload = false
      }
    },
    start,
    stop: () => server.stop(),
    changeMap: map => server.changeMap(String(map)),
    admins: () => admins.view(admins.readEntries(root)),
    adminAction: async input => {
      const action = admins.validateAction(input)
      const code = action.kind === 'invite' ? admins.inviteCode() : undefined
      if (server.run) {
        // The plugin writes its file once it has taken the command; the list waits for that, a moment at most.
        const before = admins.changedAt(root)
        adminCommand(server, admins.consoleCommand(action, code))
        if (!['kick', 'team'].includes(action.kind)) await changeOf(() => admins.changedAt(root), before)
      } else {
        admins.writeEntries(root, admins.applyOffline(admins.readEntries(root), action, code))
      }
      return { ...admins.view(admins.readEntries(root)), ...(code ? { code } : {}) }
    },
    localAdmin: input => {
      if (typeof input !== 'boolean') throw Error('Expected on or off.')
      if (host.fixed?.localAdmin !== undefined)
        throw Error("This server can't tell which players are on its own computer.")
      const next = { ...settings, localAdmin: input }
      if (server.run && input) hosts.write()
      settings = saveAndRefresh(file, root, next, !!server.run, pack())
      if (server.run) {
        server.configure(settings)
        // The plugin sets its variable and gives the players on the server their roles again.
        setLocalAdmin(server, input)
      }
      server.log(
        input ? 'Players on this computer are admins.' : 'Players on this computer are no longer admins.',
        'success'
      )
      changed()
      return snapshot()
    },
    command: text => server.command(text),
    advertPicture: input => storePicture(input),
    advertPreview: hash => previewPicture(hash),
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
    installed: () => installed(root),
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
