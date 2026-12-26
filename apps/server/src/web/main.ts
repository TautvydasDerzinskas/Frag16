// The Docker image's entry: Frag16 Server's servers (main/fleet.ts) and its web server. Bundled to dist-web/web.cjs,
// next to the pages in dist-web/web/ and, when the image has it, the play page in dist-web/play/ (apps/play).
//   FRAG16_DATA      the data volume: settings, the engine folders and each game's own files (default /data)
//   FRAG16_ENGINE    the engine the image was built with (default /opt/frag16-server/engine-v1)
//   FRAG16_AMXX      the AMX Mod X bundle (default /opt/frag16-server/<bundle name>)
//   FRAG16_MAP_PACK  Frag16's map pack (default /opt/frag16-server/map-pack)
//   FRAG16_WEB_PORT  the web server's TCP port, which no game server may take (default 8080)
//   FRAG16_STEAMCMD  SteamCMD, for downloading the game data (default /opt/steamcmd/steamcmd.sh, where the image has it)
//   FRAG16_GAME_DATA set to steam to download Counter-Strike's missing game data at start, for hosts that never open
//                    the page
//   FRAG16_LISTED    set to 0 to keep the server off Xash3D's master servers and frag16.com's list (listed by default)
//   FRAG16_REGISTRY  frag16.com's server list, which a listed server registers with; 0 keeps it off that list only
//   FRAG16_ADDRESS   the address players reach this host at (an IP address or a name), for their map downloads
//   FRAG16_VERSION   the image's version, which the list and the version check use (set when the image is built)
import fs from 'node:fs'
import path from 'node:path'
import * as amxx from '../games/cs16/amxx.ts'
import type { Controller } from '../main/controller.ts'
import { createFleet, serverPaths } from '../main/fleet.ts'
import { GITHUB_RELEASES } from '../../../../packages/protocol/src/githubReleases.ts'
import { hasGameData } from '../games/cs16/game-folder.ts'
import type { GameId } from '../shared/games.ts'
import { PACK_FILES, PACK_FOLDER, packAt } from '../games/cs16/map-pack.ts'
import { createServices, servicesPort } from '../main/services.ts'
import { registryUrl } from '../main/registry.ts'
import { createAdminLock } from './admin-lock.ts'
import { createWebServer } from './http.ts'
import { loadPlay, type PlayHost, playServer } from './play.ts'
import { seedEngine } from './seed.ts'

const data = process.env.FRAG16_DATA ?? '/data'
const admin = createAdminLock(data)
/** Counter-Strike's files are where a volume from before Frag16 Server ran other games has them. */
const game = path.join(data, 'game')
/** Each game's own files in the volume: a folder named after any other game. */
const folder = (id: GameId): string => (id === 'cs16' ? game : path.join(data, id))
const seed = process.env.FRAG16_ENGINE ?? '/opt/frag16-server/engine-v1'
const port = Number(process.env.FRAG16_WEB_PORT ?? 8080)
if (port === servicesPort()) throw Error('Use different ports for FRAG16_SERVICES_PORT and FRAG16_WEB_PORT.')
const steamcmd = process.env.FRAG16_STEAMCMD ?? '/opt/steamcmd/steamcmd.sh'
const pack = packAt(process.env.FRAG16_MAP_PACK ?? path.join('/opt/frag16-server', PACK_FOLDER))

/** Each server's play page, made the first time it's asked for. */
const plays = new Map<number, { folder: string | null; host?: PlayHost }>()
// The container's log shows each server's console too, from the lines written while its controller started.
const attach = (id: number, controller: Controller) => {
  const line = (message: string) => console.log(`[server ${id}] ${message}`)
  for (const { message } of controller.server.logs) line(message)
  controller.server.on('log', ({ message }: { message: string }) => line(message))
}
const services = createServices(servicesPort(), registryUrl(process.env.FRAG16_REGISTRY))
const fleet = createFleet({
  data,
  folder,
  webPort: port,
  steam: fs.existsSync(steamcmd) ? [steamcmd] : undefined,
  host: {
    bundle: amxx.supported ? (process.env.FRAG16_AMXX ?? path.join('/opt/frag16-server', amxx.bundleName)) : null,
    pack,
    packFetch: fetch,
    hasTray: false,
    // In a container the game data is in the volume (`folder`), and the servers listen on every interface: Docker's
    // port mapping decides who reaches them. They are listed on the master servers unless the host says not to.
    // Docker can't tell who is local: every player, and the host too, arrives from the gateway's address.
    fixed: { lan: true, listed: process.env.FRAG16_LISTED !== '0', localAdmin: false },
    services,
    directDir: path.join(__dirname, 'direct'),
    registry: registryUrl(process.env.FRAG16_REGISTRY),
    version: process.env.FRAG16_VERSION ?? 'dev',
    install: 'docker',
    releases: GITHUB_RELEASES,
    address: process.env.FRAG16_ADDRESS || undefined
  },
  // Each server writes into its engine folder (configs, AMX Mod X, plugin data), so each has its own copy of the
  // image's engine in the volume, copied again when the image's engine changes.
  seed: root => {
    if (seedEngine(seed, root)) console.log(`Frag16 Server: copied the image's engine to ${root}.`)
  },
  attach,
  detach: id => plays.delete(id)
})

function play(id: number): PlayHost | undefined {
  const controller = fleet.get(id)
  if (!controller) return undefined
  const folder = controller.pack()
  const cached = plays.get(id)
  if (cached?.folder === folder) return cached.host
  const host = loadPlay({
    dir: path.join(__dirname, 'play'),
    game,
    server: path.join(serverPaths(data, id).root, 'cstrike'),
    ...(folder ? { pack: path.join(folder, PACK_FILES) } : {}),
    running: () => playServer(controller.snapshot())
  })
  if (host)
    host.connect = origin => {
      const { state, run } = controller.server
      return state.status === 'Online' && run ? services.localPlay(run.settings.port, origin) : undefined
    }
  plays.set(id, { folder, host })
  return host
}

const server = createWebServer(
  {
    handlers: fleet.handlers,
    events: fleet.events,
    server: id => fleet.get(id),
    first: () => fleet.ids()[0]
  },
  path.join(__dirname, 'web'),
  play,
  admin
)
server.listen(port, () =>
  console.log(
    `Frag16 Server: the control page is at http://localhost:${port}/ (port ${port} in the container)` +
      (fs.existsSync(path.join(__dirname, 'play', 'host.cjs')) ? ', with a play page for each server.' : '.')
  )
)
// The servers that were running when the container stopped start again, before a download that would hold them back.
void fleet.resume()
if (process.env.FRAG16_GAME_DATA === 'steam' && !hasGameData(game)) {
  // A failed download is in the log already; the page offers it again.
  void Promise.resolve(fleet.handlers.downloadGame('cs16')).catch(() => {})
}

let stopping = false
async function stop(signal: string): Promise<void> {
  if (stopping) return
  stopping = true
  console.log(`Frag16 Server: ${signal}, stopping.`)
  server.close()
  server.closeAllConnections()
  await fleet.close()
  process.exit(0)
}
process.on('SIGTERM', () => void stop('SIGTERM'))
process.on('SIGINT', () => void stop('SIGINT'))
