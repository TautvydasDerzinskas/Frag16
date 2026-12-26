// Counter-Strike 1.6's part of a server's controller: AMX Mod X and its plugins, the admin plugin's list and the local
// admin switch, YaPB's download, the advertisement pictures, and which maps and files a server has.
import fs from 'node:fs'
import path from 'node:path'
import type { AdvertImage, AdvertPictureInfo } from '../../shared/types.ts'
import { AdvertImageError, checkImage, imageToSprite } from '../../shared/advert-image.ts'
import { describeSprite, fromBase64, pictureOf } from '../../shared/advert-picture.ts'
import { mapsFor } from '../../shared/maps.ts'
import * as admins from '../../main/admins.ts'
import { createAdvertStore } from '../../main/advert-store.ts'
import { advertSprite, bundleSpots } from '../../main/advert.ts'
import * as amxx from '../../main/amxx.ts'
import { hostsKeeper } from '../../main/local-host.ts'
import { extraMaps, PACK_FILES, runnable } from '../../main/map-pack.ts'
import { botsInstalled, installBots } from '../../main/runtime.ts'
import type { ControlHost, GameControl } from '../driver.ts'
import { checkData, plan } from './launch.ts'
import { modeOf, withMode } from './modes.ts'
import { adminCommand, setLocalAdmin } from './run.ts'
import type { Cs16Settings } from './settings.ts'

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
export function pluginProblem(
  bundle: string | null,
  { amxx: settings }: Pick<Cs16Settings, 'amxx'>
): string | undefined {
  if (!settings.enabled) return undefined
  if (!amxx.available(bundle)) return 'AMX Mod X is unavailable in this build.'
  const missing = amxx.unavailable(bundle, settings.plugins)
  return missing && `${missing.name} is not in this build yet.`
}

/** Why a new server can't run its mode in this build: the bundle lacks the mode's plugin. */
export function modeProblem(settings: Cs16Settings, bundle: string | null): string | undefined {
  const plugin = withMode([], modeOf(settings))
  if (!settings.amxx.enabled || !plugin.length || amxx.available(bundle, plugin)) return undefined
  return `${amxx.catalog.find(entry => entry.id === plugin[0])?.name} is not in this build.`
}

export function control(host: ControlHost<Cs16Settings>): GameControl<Cs16Settings> {
  const { root, bundle, pack, server } = host
  const pictures =
    host.adverts ?? createAdvertStore(path.join(host.dir, 'adverts'), () => [pictureOf(host.settings().amxx.options)])
  const hosts = hostsKeeper(root)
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

  return {
    plan: settings => plan(settings, root, bundle, pack(), pictures),
    maps: settings => runnable(mapsFor(modeOf(settings), extraMaps(pack())), pack()),
    checkMap: (settings, map) => checkData(settings.folder, map, pack()),
    served: folder => ({
      own: path.join(root, 'cstrike'),
      pack: folder,
      packFiles: folder ? path.join(folder, PACK_FILES) : undefined
    }),
    view: () => ({
      catalog: amxx.catalog,
      amxxAvailable: amxx.available(bundle),
      gamedataMismatch: amxx.gamedataMismatch(root, bundle),
      botsInstalled: botsInstalled(root),
      advertMaps: advertMaps()
    }),
    // The plugins a profile names change between releases: the checked list is the one to keep.
    loaded: (previous, settings) => amxx.supported && JSON.stringify(previous.amxx) !== JSON.stringify(settings.amxx),
    incoming(next, input) {
      const current = host.settings()
      const data = input as Partial<Cs16Settings>
      if (
        amxx.supported &&
        (!data.amxx?.enabled ||
          amxx.required.some(
            id =>
              // A mode change may remove a locked plugin or restore one absent from the previous form.
              current.amxx.plugins.includes(id) && next.amxx.plugins.includes(id) && !data.amxx?.plugins.includes(id)
          ))
      ) {
        throw Error('AMX Mod X and all locked plugins are required on this server.')
      }
      // The Admins section's switch saves this one, so a form with an older value must not undo it.
      return { ...next, localAdmin: current.localAdmin }
    },
    startup: settings => settings.amxx,
    check(next) {
      const picture = pictureOf(next.amxx.options)
      if (picture && !pictures.has(picture)) throw Error('That picture is no longer stored. Upload it again.')
      const plugins = pluginProblem(bundle, next)
      if (plugins) throw Error(plugins)
      if (next.bots.enabled && !botsInstalled(root)) throw Error('Download YaPB to add bots.')
    },
    saved: () => pictures.clean(),
    state(state) {
      // The network can change while the server runs, and this computer's old address go to someone else's.
      if (state.status !== 'Online' || !host.settings().localAdmin || !state.amxxLoaded) return
      try {
        hosts.refresh()
      } catch (error) {
        server.log("Could not update this computer's addresses for the admin plugin. " + message(error), 'error')
      }
    },
    handlers: {
      installBots: () => (botsInstalled(root) ? host.snapshot() : host.download(installBots)),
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
        if (server.run && input) hosts.write()
        const saved = host.save({ ...host.settings(), localAdmin: input })
        if (server.run) {
          server.configure(saved)
          // The plugin sets its variable and gives the players on the server their roles again.
          setLocalAdmin(server, input)
        }
        server.log(
          input ? 'Players on this computer are admins.' : 'Players on this computer are no longer admins.',
          'success'
        )
        host.changed()
        return host.snapshot()
      },
      advertPicture: input => storePicture(input),
      advertPreview: hash => previewPicture(hash)
    }
  }
}
