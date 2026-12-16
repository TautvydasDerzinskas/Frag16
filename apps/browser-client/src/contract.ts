import { z } from "zod";
import { MapName, ReportedMode } from "@frag16/protocol";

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

/** The selected host's live server.json. */
export const PlayServer = z.object({
  name: z.string().max(64),
  map: MapName,
  players: z.int().min(0).max(64),
  slots: z.int().min(1).max(64),
  port: z.int().min(1024).max(65535),
  amxx: z.boolean(),
  mode: ReportedMode.optional(),
});
