// What the web play page (src/page) and the service behind it (src/server) agree on. The page is on frag16.com; the
// service on play.frag16.com answers, for each server frag16.com lists, under /servers/<ip>:<port>/:
//   server.json   the server as it is now (PlayServer)
//   content/      the content protocol (packages/protocol ContentManifest): the game's files and the server's own
//   socket        a WebSocket carrying the game's datagrams, one message each, to the server and back
import { z } from "zod";
import { ListedMode } from "@frag16/protocol";

/** A server's address as the list gives it: an IPv4 address and its game port. */
const ADDRESS = /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d):(\d{1,5})$/;

export type ServerAddress = { host: string; port: number };

/** `ip:port` as an address, or undefined for anything else (a name, IPv6, a port out of range). */
export function parseServerAddress(text: string): ServerAddress | undefined {
  const match = ADDRESS.exec(text);
  if (!match) return undefined;
  const port = Number(match[4]);
  if (port < 1 || port > 65535) return undefined;
  return { host: text.slice(0, text.lastIndexOf(":")), port };
}

export const formatServerAddress = ({ host, port }: ServerAddress): string => `${host}:${port}`;

/** Where a server's part of the service is, under the service's address. */
export const serverPath = (address: ServerAddress): string => `/servers/${formatServerAddress(address)}/`;

/** GET /servers/<address>/server.json: the server as it answers now, with what frag16.com's list says. */
export const PlayServer = z.object({
  address: z.string(),
  name: z.string().max(64),
  map: z.string().max(32),
  players: z.int().min(0).max(64),
  slots: z.int().min(0).max(64),
  mode: ListedMode.catch("unknown"),
  /** Two letters, when frag16.com knows the address's country. */
  country: z.string().length(2).nullable(),
});
export type PlayServer = z.infer<typeof PlayServer>;

/** Why the service has nothing to join: the server isn't on frag16.com's list, or the service isn't ready. */
export const PlayError = z.object({ error: z.string().max(300) });
