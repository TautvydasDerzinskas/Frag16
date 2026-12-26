// The game ports are UDP only. The admin page and shared services reserve their own ports.
import { DEFAULT_SERVICES_PORT } from '../../../../packages/protocol/src/webPlay.ts'
import { GAMES } from './games.ts'
export { DEFAULT_SERVICES_PORT }
export const PORT_MIN = 1024
export const PORT_MAX = 65535
/** Counter-Strike's usual port, where the first server sits and the search for a free one starts. */
export const FIRST_PORT: number = GAMES.cs16.port
/** The game ports the Docker examples publish: one for each server the container may run (MAX_SERVERS). */
export const PUBLISHED_PORTS = { first: 27015, last: 27022 } as const

/** A server whose port is taken: its name for the message. */
export type PortUser = { name: string; port: number }

/** Why `port` can't be a server's port beside `others` and the page on `webPort`, or undefined when it can. */
export function portProblem(
  port: number,
  others: readonly PortUser[],
  webPort: number,
  services = DEFAULT_SERVICES_PORT
): string | undefined {
  if (!Number.isInteger(port) || port < PORT_MIN || port > PORT_MAX)
    return `Use a port from ${PORT_MIN} to ${PORT_MAX}.`
  if (port === webPort) return `${port} is this page's own port.`
  if (port === services) return `${port} is reserved for web play and downloads.`
  const user = others.find(other => other.port === port)
  return user && `${user.name} uses ${port}.`
}

/** The first port from `from` up that no server uses and isn't the page's, or undefined when none is left. */
export function nextPort(
  used: readonly number[],
  webPort: number,
  from = FIRST_PORT,
  services = DEFAULT_SERVICES_PORT
): number | undefined {
  for (let port = Math.max(from, PORT_MIN); port <= PORT_MAX; port++) {
    if (port !== webPort && port !== services && !used.includes(port)) return port
  }
  return from > PORT_MIN ? nextPort(used, webPort, PORT_MIN, services) : undefined
}

/** Ports in runs of consecutive numbers, as Docker writes them: "27015-27017", or "27020" alone. */
export function portRuns(ports: readonly number[]): string[] {
  const sorted = [...new Set(ports)].sort((a, b) => a - b)
  const runs: [number, number][] = []
  for (const port of sorted) {
    const last = runs.at(-1)
    if (last && port === last[1] + 1) last[1] = port
    else runs.push([port, port])
  }
  return runs.map(([first, last]) => (first === last ? String(first) : `${first}-${last}`))
}

/** The lines of a compose file's `ports:` that publish the page and game ports, plus the shared TCP and UDP port. */
export function publishLines(ports: readonly number[], webPort: number, services = DEFAULT_SERVICES_PORT): string[] {
  const runs = portRuns(ports)
  return [
    `${webPort}:${webPort}`,
    ...runs.map(run => `${run}:${run}/udp`),
    `${services}:${services}/udp`,
    `${services}:${services}/tcp`
  ]
}

/** Whether every port is among those the Docker examples publish. */
export const inPublishedRange = (ports: readonly number[]): boolean =>
  ports.every(port => port >= PUBLISHED_PORTS.first && port <= PUBLISHED_PORTS.last)
