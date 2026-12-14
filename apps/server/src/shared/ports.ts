// The game ports of the servers one Docker container runs. Each server takes its number on UDP for the game and on
// TCP for frag16.com's status check, so no two may share one, and none may take the page's own port. Shared by the
// main process, which refuses a clash, and the page, which checks as the host types.

export const PORT_MIN = 1024
export const PORT_MAX = 65535
/** Counter-Strike's usual port, where the first server sits and the search for a free one starts. */
export const FIRST_PORT = 27015
/** The game ports the Docker examples publish: one for each server the container may run (MAX_SERVERS). */
export const PUBLISHED_PORTS = { first: 27015, last: 27022 } as const

/** A server whose port is taken: its name for the message. */
export type PortUser = { name: string; port: number }

/** Why `port` can't be a server's port beside `others` and the page on `webPort`, or undefined when it can. */
export function portProblem(port: number, others: readonly PortUser[], webPort: number): string | undefined {
  if (!Number.isInteger(port) || port < PORT_MIN || port > PORT_MAX)
    return `Use a port from ${PORT_MIN} to ${PORT_MAX}.`
  if (port === webPort) return `${port} is this page's own port.`
  const user = others.find(other => other.port === port)
  return user && `${user.name} uses ${port}.`
}

/** The first port from `from` up that no server uses and isn't the page's, or undefined when none is left. */
export function nextPort(used: readonly number[], webPort: number, from = FIRST_PORT): number | undefined {
  for (let port = Math.max(from, PORT_MIN); port <= PORT_MAX; port++) {
    if (port !== webPort && !used.includes(port)) return port
  }
  return from > PORT_MIN ? nextPort(used, webPort, PORT_MIN) : undefined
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

/** The lines of a compose file's `ports:` that publish the page and every game port, on UDP and on TCP. */
export function publishLines(ports: readonly number[], webPort: number): string[] {
  const runs = portRuns(ports)
  return [`${webPort}:${webPort}`, ...runs.map(run => `${run}:${run}/udp`), ...runs.map(run => `${run}:${run}/tcp`)]
}

/** Whether every port is among those the Docker examples publish. */
export const inPublishedRange = (ports: readonly number[]): boolean =>
  ports.every(port => port >= PUBLISHED_PORTS.first && port <= PUBLISHED_PORTS.last)
