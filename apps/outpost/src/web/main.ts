// The Docker image's entry: Outpost's controller and web server. Bundled to dist/web.cjs, next to the page in dist/web/.
//   OUTPOST_DATA      the data volume: settings, the engine folder and the game data (default /data)
//   OUTPOST_ENGINE    the engine the image was built with (default /opt/outpost/engine-v1)
//   OUTPOST_AMXX      the AMX Mod X bundle (default /opt/outpost/<bundle name>)
//   OUTPOST_WEB_PORT  the web server's TCP port (default 8080)
import path from 'node:path'
import * as amxx from '../main/amxx.ts'
import { createController } from '../main/controller.ts'
import { createWebServer } from './http.ts'
import { seedEngine } from './seed.ts'

const data = process.env.OUTPOST_DATA ?? '/data'
const root = path.join(data, 'engine-v1')
const seed = process.env.OUTPOST_ENGINE ?? '/opt/outpost/engine-v1'
const port = Number(process.env.OUTPOST_WEB_PORT ?? 8080)

if (seedEngine(seed, root)) console.log(`Outpost: copied the image's engine to ${root}.`)
const controller = createController({
  root,
  file: path.join(data, 'server.json'),
  bundle: amxx.supported ? (process.env.OUTPOST_AMXX ?? path.join('/opt/outpost', amxx.bundleName)) : null,
  hasTray: false,
  // In a container the game data is in the volume, and the server listens on every interface: Docker's port mapping
  // decides who reaches it.
  fixed: { folder: path.join(data, 'game'), lan: true }
})
// The container's log shows the server's console too, from the lines written while the controller started.
for (const { message } of controller.server.logs) console.log(message)
controller.server.on('log', ({ message }: { message: string }) => console.log(message))
const server = createWebServer(controller, path.join(__dirname, 'web'))
server.listen(port, () => console.log(`Outpost: the control page is at http://localhost:${port}/ (port ${port} in the container).`))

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
