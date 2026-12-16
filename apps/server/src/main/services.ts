import { localAccess } from './local-play.ts'
import type { LocalPlay } from '../../../../packages/protocol/src/webPlay.ts'
import { desktopPlay } from './desktop-play.ts'
import { certificates, rotationDue } from './certificate.ts'
import { directContent } from './web-content.ts'
import { listenForPlay, type Game } from './direct.ts'
import { listenOnGamePort, type GamePortHandlers } from './game-port.ts'
import type { PlayContext } from '../web/play.ts'
import { DEFAULT_SERVICES_PORT, PORT_MAX, PORT_MIN } from '../shared/ports.ts'

export function servicesPort(raw = process.env.FRAG16_SERVICES_PORT) {
  const port = Number(raw ?? DEFAULT_SERVICES_PORT)
  if (!Number.isInteger(port) || port < PORT_MIN || port > PORT_MAX) throw Error('Invalid FRAG16_SERVICES_PORT')
  return port
}

/** One TCP endpoint and one HTTP/3 endpoint for the app. Only registered games accept public web play. */
export function createServices(port: number, registry?: string, desktop = !!process.versions.electron) {
  const origin =
    registry && /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(registry)
      ? new URL(registry).origin
      : 'https://frag16.com'
  let single: { gamePort: number; context: PlayContext } | undefined
  const routes = new Map<number, GamePortHandlers>()
  const games = new Map<number, Game>()
  const changes = new Map<number, () => void>()
  let keys: Awaited<ReturnType<typeof certificates>> | undefined
  let tcp: Awaited<ReturnType<typeof listenOnGamePort>> | undefined
  let udp: Awaited<ReturnType<typeof listenForPlay>> | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let pending = Promise.resolve()
  function schedule<T>(job: () => Promise<T>) {
    const result = pending.then(job)
    pending = result.then(
      () => {},
      () => {}
    )
    return result
  }
  async function refresh(host: string) {
    if (!games.size) return
    const now = Date.now()
    if (udp?.alive && keys && !rotationDue(keys.current, udp.active, now)) return
    const previous = udp
    try {
      if (!keys || rotationDue(keys.current, udp?.active ?? 0, now)) keys = await certificates(now, keys?.next)
      udp = undefined
      await previous?.close()
      udp = single
        ? await desktopPlay(port, host, origin, single.gamePort, single.context, keys.current)
        : await listenForPlay(port, host, origin, games, keys.current)
    } catch (error) {
      console.error(`Web play unavailable on UDP ${port}, retrying in one minute.`, error)
    }
    if (previous !== udp) for (const notify of changes.values()) notify()
  }
  function available(gamePort: number) {
    return !!udp?.alive && games.has(gamePort)
  }
  function registration(gamePort: number) {
    return {
      servicePort: port,
      fingerprints: udp?.alive && games.get(gamePort)?.content ? keys?.fingerprints : undefined
    }
  }
  function localPlay(gamePort: number, origin: string): LocalPlay | undefined {
    const game = games.get(gamePort)
    if (!udp?.alive || !keys || !game?.local) return
    const ticket = game.local.issue(origin)
    if (ticket) return { gamePort, servicePort: port, fingerprints: keys.fingerprints, ticket }
  }
  function attach(
    gamePort: number,
    host: string,
    handlers: GamePortHandlers,
    context: PlayContext | undefined,
    changed: () => void,
    dockerPlay = false
  ) {
    return schedule(async () => {
      if (routes.has(gamePort)) throw Error('Game port already in use')
      tcp ??= await listenOnGamePort(port, routes, host)
      routes.set(gamePort, handlers)
      if (context || dockerPlay) {
        try {
          if (desktop && context) single = { gamePort, context }
          games.set(gamePort, {
            content: context && directContent(context),
            local: dockerPlay ? localAccess() : undefined,
            sessions: new Set()
          })
          // Existing games need fresh pins. This game registers once attach returns.
          await refresh(host)
          changes.set(gamePort, changed)
          timer ??= setInterval(() => void schedule(() => refresh(host)), 60000).unref()
        } catch (error) {
          console.error('Could not load web play content', error)
        }
      }
    })
  }
  function detach(gamePort: number) {
    return schedule(async () => {
      routes.delete(gamePort)
      changes.delete(gamePort)
      const game = games.get(gamePort)
      games.delete(gamePort)
      if (single?.gamePort === gamePort) single = undefined
      if (game) for (const session of game.sessions) session.close()
      await game?.content?.close()
      if (!games.size) {
        clearInterval(timer)
        timer = undefined
        await udp?.close()
        udp = undefined
      }
      if (!routes.size && tcp) {
        const server = tcp
        tcp = undefined
        server.closeAllConnections()
        await new Promise(resolve => server.close(resolve))
      }
    })
  }
  return { port, attach, detach, available, registration, localPlay, finished: () => pending }
}
