// Where the client keeps its own files, all under Electron's userData folder: what it downloads (Valve's game data when
// Steam has none, SteamCMD, Frag16's map pack), each server's own files, and its settings.
import { join } from "node:path";
import type { ServerAddress } from "./link";

export type ClientPaths = {
  root: string;
  /** Valve's game data as SteamCMD downloads it, valve/ and cstrike/, when Steam's Half-Life isn't used. */
  game: string;
  steamCmd: string;
  /** Frag16's map pack: its cstrike/ folder, and the stamp of the release it came from. */
  mapPack: string;
  /** Each server's own files, one folder per address (serverFolder), each laid out as cstrike/. */
  servers: string;
  settings: string;
  /** The version check's last answer from GitHub (updates.ts). */
  updates: string;
};

export const clientPaths = (root: string): ClientPaths => ({
  root,
  game: join(root, "game"),
  steamCmd: join(root, "steamcmd"),
  mapPack: join(root, "map-pack"),
  servers: join(root, "servers"),
  settings: join(root, "client.json"),
  updates: join(root, "updates.json"),
});

/**
 * The folder for a server's own files, laid out as its cstrike/ folder. A host is an IPv4 address or a DNS name (link.ts allows nothing else), so it is
 * safe as a folder name as it is.
 */
export const serverFolder = (paths: ClientPaths, address: ServerAddress): string =>
  join(paths.servers, `${address.host}_${address.port}`);
