// The Docker image's entry: Frag16 Server's controller and web server. Bundled to dist-web/web.cjs, next to the page in
// dist-web/web/ and, when the image has it, the play page in dist-web/play/ (apps/play).
//   FRAG16_DATA      the data volume: settings, the engine folder and the game data (default /data)
//   FRAG16_ENGINE    the engine the image was built with (default /opt/frag16-server/engine-v1)
//   FRAG16_AMXX      the AMX Mod X bundle (default /opt/frag16-server/<bundle name>)
//   FRAG16_WEB_PORT  the web server's TCP port (default 8080)
//   FRAG16_STEAMCMD  SteamCMD, for downloading the game data (default /opt/steamcmd/steamcmd.sh, where the image has it)
//   FRAG16_GAME_DATA set to steam to download missing game data at start, for hosts that never open the page
//   FRAG16_LISTED    set to 0 to keep the server off Xash3D's master servers and frag16.com's list (listed by default)
//   FRAG16_REGISTRY  frag16.com's server list, which a listed server registers with; 0 keeps it off that list only
//   FRAG16_VERSION   the image's version, which the list and the version check use (set when the image is built)
import fs from 'node:fs'
import path from 'node:path'
import * as amxx from '../main/amxx.ts'
import { createController } from '../main/controller.ts'
import { GITHUB_RELEASES } from '../main/github.ts'
import { registryUrl } from '../main/registry.ts'
import { createWebServer } from './http.ts'
import { loadPlay, playServer } from './play.ts'
import { seedEngine } from './seed.ts'

const data = process.env.FRAG16_DATA ?? '/data'
const root = path.join(data, 'engine-v1')
const game = path.join(data, 'game')
const seed = process.env.FRAG16_ENGINE ?? '/opt/frag16-server/engine-v1'
const port = Number(process.env.FRAG16_WEB_PORT ?? 8080)
const steamcmd = process.env.FRAG16_STEAMCMD ?? '/opt/steamcmd/steamcmd.sh'

if (seedEngine(seed, root)) console.log(`Frag16 Server: copied the image's engine to ${root}.`)
const controller = createController({
  root,
  file: path.join(data, 'server.json'),
  bundle: amxx.supported ? (process.env.FRAG16_AMXX ?? path.join('/opt/frag16-server', amxx.bundleName)) : null,
  hasTray: false,
  steam: fs.existsSync(steamcmd) ? [steamcmd] : undefined,
  // Every open page hears of a change made from another, or of a download that ended: the whole snapshot again.
  changed: () => controller.server.emit('refresh', controller.snapshot()),
  // In a container the game data is in the volume, and the server listens on every interface: Docker's port mapping
  // decides who reaches it. It is listed on the master servers unless the host says not to.
  fixed: { folder: game, lan: true, listed: process.env.FRAG16_LISTED !== '0' },
  registry: registryUrl(process.env.FRAG16_REGISTRY),
  version: process.env.FRAG16_VERSION ?? 'dev',
  install: 'docker',
  releases: GITHUB_RELEASES
})
// The container's log shows the server's console too, from the lines written while the controller started.
for (const { message } of controller.server.logs) console.log(message)
controller.server.on('log', ({ message }: { message: string }) => console.log(message))
const play = loadPlay({
  dir: path.join(__dirname, 'play'),
  game,
  server: path.join(root, 'cstrike'),
  running: () => playServer(controller.snapshot())
})
const server = createWebServer(controller, path.join(__dirname, 'web'), play)
server.listen(port, () =>
  console.log(
    `Frag16 Server: the control page is at http://localhost:${port}/ (port ${port} in the container)` +
      (play ? `, and the game at http://localhost:${port}/play/.` : '.')
  )
)
if (process.env.FRAG16_GAME_DATA === 'steam' && !controller.snapshot().gameData.found) {
  // A failed download is in the log already; the page offers it again.
  void Promise.resolve(controller.handlers.downloadGame(undefined)).catch(() => {})
}

let stopping = false
async function stop(signal: string): Promise<void> {
  if (stopping) return
  stopping = true
  console.log(`Frag16 Server: ${signal}, stopping.`)
  server.close()
  server.closeAllConnections()
  await controller.close()
  process.exit(0)
}
process.on('SIGTERM', () => void stop('SIGTERM'))
process.on('SIGINT', () => void stop('SIGINT'))
