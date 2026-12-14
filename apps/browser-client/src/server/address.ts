// Addresses: where a link may go, and where a player comes from. A link only ever goes to a server frag16.com lists,
// and frag16.com lists only addresses it reached from the internet; checking again here means a wrong list can't aim
// the service at its own machine or the network around it.
import type { IncomingMessage } from "node:http";
import { isIPv4 } from "node:net";

/**
 * Whether `ip` is an IPv4 address on the public internet: not this machine, a private or shared network, a link-local,
 * documentation, benchmarking, multicast or reserved address.
 */
export function publicIPv4(ip: string): boolean {
  if (!isIPv4(ip)) return false;
  const [a = 0, b = 0, c = 0] = ip.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

/**
 * The address a request comes from: the one in `header` when a reverse proxy in front names it there (the last, for a
 * list such as X-Forwarded-For, which each proxy appends to), else the connection's own.
 */
export function clientAddress(req: Pick<IncomingMessage, "headers" | "socket">, header: string | undefined): string {
  const named = header ? req.headers[header] : undefined;
  const value = (Array.isArray(named) ? named.at(-1) : named)?.split(",").at(-1)?.trim();
  return value || req.socket.remoteAddress || "unknown";
}
