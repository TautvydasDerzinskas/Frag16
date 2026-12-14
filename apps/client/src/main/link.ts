// frag16:// links: frag16.com's server list opens a server in the game client with `frag16://<address>:<port>`. The
// system hands the link over as text (macOS in an event, Windows and Linux as an argument), so it is read strictly:
// an IPv4 address or a host name, and a port, nothing else. It never reaches the engine as text: the client resolves
// it to an IPv4 address and the game's datagrams go there.
import { lookup } from "node:dns/promises";
import { isIPv4 } from "node:net";

export const SCHEME = "frag16";
/** A server's game port when the link names none. */
export const DEFAULT_PORT = 27015;

export type ServerAddress = { host: string; port: number };

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
/** A DNS name: dot-separated labels of letters, digits and inner hyphens, with a letter somewhere in the last. */
const LABEL = /^(?!-)[a-z\d-]{1,63}(?<!-)$/;

/** Whether `host` is an IPv4 address or a DNS name a link may name. */
export function validHost(host: string): boolean {
  if (IPV4.test(host)) return true;
  if (host.length > 253) return false;
  const labels = host.split(".");
  return labels.every((label) => LABEL.test(label)) && /[a-z]/.test(labels.at(-1) ?? "");
}

/**
 * The server a frag16:// link names, or undefined for anything else: `frag16://203.0.113.24:27015`, with or without
 * a slash at the end, and `frag16://play.example.com` (port 27015). Paths, queries, user names and IPv6 are refused.
 */
export function parseLink(text: string): ServerAddress | undefined {
  if (text.length > 300) return undefined;
  const match = /^frag16:\/\/([^/:?#@\s]+)(?::(\d{1,5}))?\/?$/i.exec(text.trim());
  if (!match) return undefined;
  const host = match[1]!.toLowerCase();
  const port = match[2] === undefined ? DEFAULT_PORT : Number(match[2]);
  if (!validHost(host) || !Number.isInteger(port) || port < 1 || port > 65535) return undefined;
  return { host, port };
}

/** An address as the list and the window give it, `host:port` or a bare host (port 27015), read as a link is. */
export const parseAddress = (text: string): ServerAddress | undefined =>
  /^[^/]*$/.test(text) ? parseLink(`${SCHEME}://${text}`) : undefined;

/** Looks up a host name's IPv4 address. */
export type Lookup = (host: string) => Promise<string>;
const lookupIPv4: Lookup = async (host) => (await lookup(host, { family: 4 })).address;

/** The address with its host as an IPv4 address: the game's link and the server's own files go by it. */
export async function resolveAddress(address: ServerAddress, find: Lookup = lookupIPv4): Promise<ServerAddress> {
  if (isIPv4(address.host)) return address;
  let host: string;
  try {
    host = await find(address.host);
  } catch {
    throw Error(`Couldn't find the server ${address.host}.`);
  }
  if (!isIPv4(host)) throw Error(`Couldn't find the server ${address.host}.`);
  return { host, port: address.port };
}

/** The first frag16:// link among a process's arguments, as Windows and Linux start the client with one. */
export function linkInArgs(argv: readonly string[]): ServerAddress | undefined {
  for (const arg of argv) {
    if (!arg.toLowerCase().startsWith(SCHEME + "://")) continue;
    const address = parseLink(arg);
    if (address) return address;
  }
  return undefined;
}

/** `host:port`, as the list and the game show an address. */
export const formatAddress = ({ host, port }: ServerAddress): string => `${host}:${port}`;

/** The link that opens `address` in the client. */
export const linkTo = (address: ServerAddress): string => `${SCHEME}://${formatAddress(address)}`;
