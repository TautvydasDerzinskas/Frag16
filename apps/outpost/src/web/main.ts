// The Docker image's entry: Outpost's controller and web server. Bundled to dist-web/web.cjs, next to the page in
// dist-web/web/ and, when the image has it, the play page in dist-web/play/ (apps/play).
//   OUTPOST_DATA      the data volume: settings, the engine folder and the game data (default /data)
//   OUTPOST_ENGINE    the engine the image was built with (default /opt/outpost/engine-v1)
//   OUTPOST_AMXX      the AMX Mod X bundle (default /opt/outpost/<bundle name>)
//   OUTPOST_WEB_PORT  the web server's TCP port (default 8080)
//   OUTPOST_STEAMCMD  SteamCMD, for downloading the game data (default /opt/steamcmd/steamcmd.sh, where the image has it)
//   OUTPOST_GAME_DATA set to steam to download missing game data at start, for hosts that never open the page
//   OUTPOST_LISTED    set to 0 to keep the server off Xash3D's master servers (listed by default)
import fs from 'node:fs'
import path from 'node:path'
import * as amxx from '../main/amxx.ts'
import { createController } from '../main/controller.ts'
import { createWebServer } from './http.ts'
import { loadPlay, playServer } from './play.ts'
import { seedEngine } from './seed.ts'

const data = process.env.OUTPOST_DATA ?? '/data'
const root = path.join(data, 'engine-v1')
const game = path.join(data, 'game')
const seed = process.env.OUTPOST_ENGINE ?? '/opt/outpost/engine-v1'
const port = Number(process.env.OUTPOST_WEB_PORT ?? 8080)
const steamcmd = process.env.OUTPOST_STEAMCMD ?? '/opt/steamcmd/steamcmd.sh'

if (seedEngine(seed, root)) console.log(`Outpost: copied the image's engine to ${root}.`)
const controller = createController({
  root,
  file: path.join(data, 'server.json'),
  bundle: amxx.supported ? (process.env.OUTPOST_AMXX ?? path.join('/opt/outpost', amxx.bundleName)) : null,
  hasTray: false,
  steam: fs.existsSync(steamcmd) ? [steamcmd] : undefined,
  // Every open page hears of a change made from another, or of a download that ended: the whole snapshot again.
  changed: () => controller.server.emit('refresh', controller.snapshot()),
  // In a container the game data is in the volume, and the server listens on every interface: Docker's port mapping
  // decides who reaches it. It is listed on the master servers unless the host says not to.
  fixed: { folder: game, lan: true, listed: process.env.OUTPOST_LISTED !== '0' }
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
    `Outpost: the control page is at http://localhost:${port}/ (port ${port} in the container)` +
      (play ? `, and the game at http://localhost:${port}/play/.` : '.')
  )
)
if (process.env.OUTPOST_GAME_DATA === 'steam' && !controller.snapshot().gameData.found) {
  // A failed download is in the log already; the page offers it again.
  void Promise.resolve(controller.handlers.downloadGame(undefined)).catch(() => {})
}

let stopping = false
async function stop(signal: string): Promise<void> {
  if (stopping) return
  stopping = true
  console.log(`Outpost: ${signal}, stopping.`)
  server.close()
  server.closeAllConnections()
  await controller.close()
  process.exit(0)
}
process.on('SIGTERM', () => void stop('SIGTERM'))
process.on('SIGINT', () => void stop('SIGINT'))
