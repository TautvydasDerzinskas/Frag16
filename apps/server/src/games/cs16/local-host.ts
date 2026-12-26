// Who counts as "on this computer" for the admin plugin's local-admin rule (desktop app only). Pure helpers, plus the
// two small files the plugin reads from its data folder:
//   frag16_hosts.ini   this computer's own IPv4 addresses, one per line
//   frag16_bridge.ini  the local UDP ports the play page's bridge uses to reach the game, "port host(0|1)" per line:
//                      host 1 when that web player's browser is on this computer
// A web player reaches the game from 127.0.0.1 through the bridge, so a loopback address alone proves nothing for
// them: the plugin trusts a bridged player only as the bridge file says.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { managedAddons } from './addons.ts'

export const HOSTS_FILE = 'frag16_hosts.ini'
export const BRIDGE_FILE = 'frag16_bridge.ini'

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

const isIpv4 = (text: string): boolean => {
  const match = IPV4.exec(text)
  return !!match && match.slice(1).every(part => Number(part) <= 255)
}

/** Every IPv4 address of this computer, from `os.networkInterfaces()`'s table, and 127.0.0.1. */
export function ownAddresses(table: ReturnType<typeof os.networkInterfaces> = os.networkInterfaces()): Set<string> {
  const own = new Set(['127.0.0.1'])
  for (const item of Object.values(table).flat()) {
    if (item && (item.family === 'IPv4' || (item.family as unknown) === 4) && isIpv4(item.address))
      own.add(item.address)
  }
  return own
}

/**
 * The address in a peer's text ("1.2.3.4:5", "::ffff:1.2.3.4", "[::1]:5", "::1"), or undefined when it isn't one.
 * IPv4-mapped IPv6 gives its IPv4 address; "::1" is the loopback "127.0.0.1".
 */
export function addressOf(peer: string | undefined): string | undefined {
  if (!peer) return undefined
  let text = peer.trim()
  const bracket = /^\[([^\]]+)\](?::\d+)?$/.exec(text)
  if (bracket) text = bracket[1]!
  else if (/^[^:]+:\d+$/.test(text)) text = text.slice(0, text.lastIndexOf(':'))
  text = text.replace(/^::ffff:/i, '')
  if (text === '::1') return '127.0.0.1'
  return isIpv4(text) ? text : undefined
}

/** Whether `peer` is this computer: any 127.x.x.x address, or one of `own`. Malformed or missing is not. */
export function isOwnAddress(peer: string | undefined, own: ReadonlySet<string>): boolean {
  const address = addressOf(peer)
  return !!address && (address.startsWith('127.') || own.has(address))
}

/** frag16_hosts.ini's text. */
export const formatHosts = (own: ReadonlySet<string>): string =>
  ["; Written by Frag16 Server: this computer's addresses.", ...[...own].sort()].join('\n') + '\n'

/** frag16_bridge.ini's text: one "port host" line per bridged web player. */
export const formatBridge = (links: ReadonlyMap<number, boolean>): string =>
  ["; Written by Frag16 Server: web players' bridge ports. host is 1 for a browser on this computer."]
    .concat([...links].sort((a, b) => a[0] - b[0]).map(([port, host]) => `${port} ${host ? 1 : 0}`))
    .join('\n') + '\n'

/** The folder the admin plugin keeps its data in, under the engine folder `root`. */
export const dataFolder = (root: string): string => path.join(root, 'cstrike', 'addons', 'amxmodx', 'data')

/** Writes `text` to `file` whole or not at all. */
function writeAtomic(file: string, text: string): void {
  fs.writeFileSync(file + '.tmp', text)
  fs.renameSync(file + '.tmp', file)
}

/** Writes this computer's addresses for the admin plugin. */
export function writeHosts(root: string, own: ReadonlySet<string> = ownAddresses()): void {
  managedAddons(root)
  const dir = dataFolder(root)
  fs.mkdirSync(dir, { recursive: true })
  writeAtomic(path.join(dir, HOSTS_FILE), formatHosts(own))
}

/**
 * Keeps the plugin's list of this computer's addresses current: `write` writes it, and `refresh` only when the addresses
 * changed since it last did. A failed refresh throws once, then waits for the next change.
 */
export function hostsKeeper(root: string, addresses: () => ReadonlySet<string> = ownAddresses) {
  let written: string | undefined
  const write = () => {
    const own = addresses()
    written = formatHosts(own)
    writeHosts(root, own)
  }
  return {
    write,
    refresh: () => {
      if (formatHosts(addresses()) !== written) write()
    }
  }
}

/**
 * The bridge's ports file in `dir`, rewritten on every change. `link` records one session's local port and returns the
 * call that forgets it; it throws when the file can't be written, so that session is refused rather than forwarded
 * unlisted. With no data folder (no plugin to tell) it records nothing.
 */
export function bridgeFile(dir: string) {
  const links = new Map<number, boolean>()
  const write = () => writeAtomic(path.join(dir, BRIDGE_FILE), formatBridge(links))
  return (port: number, host: boolean): (() => void) => {
    if (!fs.existsSync(dir)) return () => {}
    links.set(port, host)
    try {
      write()
    } catch (error) {
      links.delete(port)
      throw error
    }
    return () => {
      if (!links.delete(port)) return
      try {
        write()
      } catch {
        // A port left listed lasts until the next change; it only matters while a socket holds it.
      }
    }
  }
}
