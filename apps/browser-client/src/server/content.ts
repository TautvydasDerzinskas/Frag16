// The game's files for each listed server, as Frag16's game client gets them ready on a player's computer
// (apps/client host.ts): the server's own files (its plugins' sounds, models and sprites, its own maps) fetched from its
// game port into a folder of its own, read above Frag16's map pack and Valve's game data, as the server's engine finds
// them. Here one service gets them ready for every player of that server:
//
// - A server's files are fetched again at most once a minute, when a player asks for a map's file list: players
//   joining together cost the server one look, and its upload carries each changed file once, not once per player.
// - A map's file list is built once a minute at most for each server: building it reads the map and trims its texture
//   WADs, which holds up the links of everyone playing for a moment.
// - A server nobody has asked for in a week loses its folder.
import { promises as fs } from "node:fs";
import { join } from "node:path";
import type { ContentReply } from "@frag16/content/node";
import { type ClientData, createClientContent } from "../../../client/src/main/content.ts";
import { syncServerFiles } from "../../../client/src/main/server-files.ts";
import type { ServerAddress } from "../contract";

/** How often a server's own files are fetched again, at most, in milliseconds. */
export const SYNC_EVERY_MS = 60_000;
/** How long a map's file list answers before it's built again, in milliseconds. */
export const MANIFEST_FRESH_MS = 60_000;
/** A server's folder goes when nobody has asked for its files for this long, in milliseconds. */
export const UNUSED_MS = 7 * 24 * 60 * 60 * 1000;

/** File types a player's game never loads from the game folders: programs and libraries. */
const NOT_GAME_FILES = /\.(so|dll|dylib|exe|sh|bat|cmd|py|pl|amxx|sma)$/i;
/** Folders of the game data a player's game never reads from: the server's programs and plugins. */
const SERVER_DIRS = /^(valve|cstrike)\/(dlls|cl_dlls|addons|logs|save)\//i;

type Fetch = Parameters<typeof syncServerFiles>[0]["fetch"];
type Log = (line: string) => void;

export type RemoteContentOptions = {
  data: ClientData;
  /** Where each server's folder is made. */
  servers: string;
  fetch: Fetch;
  log?: Log;
  now?: () => number;
};

/** The part of the content protocol a request names (relative to a server's content/, decoded), or undefined. */
export function contentPath(path: string): string | undefined {
  if (path === "manifest.json") return path;
  const [kind] = path.split("/", 1);
  if (kind !== "engine" && kind !== "files" && kind !== "custom") return undefined;
  if (kind === "files" && (NOT_GAME_FILES.test(path) || SERVER_DIRS.test(path.slice("files/".length))))
    return undefined;
  return path;
}

const folderName = ({ host, port }: ServerAddress) => `${host}_${port}`;

export function createRemoteContent({ data, servers, fetch, log = () => {}, now = Date.now }: RemoteContentOptions) {
  const content = createClientContent(data);
  const used = join(servers, ".used");
  type Server = {
    syncedAt: number;
    syncing: Promise<void> | undefined;
    manifests: Map<string, { at: number; reply: ContentReply }>;
  };
  const known = new Map<string, Server>();

  function server(address: ServerAddress): Server {
    const name = folderName(address);
    let entry = known.get(name);
    if (!entry) {
      entry = { syncedAt: -Infinity, syncing: undefined, manifests: new Map() };
      known.set(name, entry);
    }
    return entry;
  }

  /** The server's own files, fetched again when the last fetch is a minute old. A failure is logged, not thrown. */
  function synced(address: ServerAddress): Promise<void> {
    const entry = server(address);
    if (entry.syncing) return entry.syncing;
    if (now() - entry.syncedAt < SYNC_EVERY_MS) return Promise.resolve();
    const name = folderName(address);
    entry.syncing = (async () => {
      try {
        const result = await syncServerFiles({ address, folder: join(servers, name), fetch });
        if (result.kind === "synced" && result.fetched)
          log(`${name}: fetched ${result.fetched} of the server's own files (${Math.ceil(result.bytes / 1024)} KB)`);
      } catch (error) {
        log(`${name}: the server's own files didn't all arrive: ${(error as Error).message}`);
      } finally {
        entry.syncedAt = now();
        entry.syncing = undefined;
        // The files may have changed: every map's list is built again.
        entry.manifests.clear();
        await fs.mkdir(used, { recursive: true });
        await fs.writeFile(join(used, name), "").catch(() => {});
      }
    })();
    return entry.syncing;
  }

  return {
    /**
     * The reply to `path` (relative to the server's content/, decoded) with its query: a map's file list once the
     * server's own files are in, the files themselves, and the engine's modules.
     */
    async reply(address: ServerAddress, path: string, query: URLSearchParams): Promise<ContentReply> {
      const allowed = contentPath(path);
      if (!allowed) return { kind: "missing" };
      const files = content.forServer(join(servers, folderName(address)));
      if (allowed !== "manifest.json") return files.reply(allowed, query);
      await synced(address);
      const map = query.get("map") ?? "";
      const entry = server(address);
      const kept = entry.manifests.get(map);
      if (kept && now() - kept.at < MANIFEST_FRESH_MS) return kept.reply;
      const reply = files.reply("manifest.json", query);
      if (reply.kind === "json") entry.manifests.set(map, { at: now(), reply });
      return reply;
    },

    /** Removes the folders of servers nobody asked for in UNUSED_MS. Says which went. */
    async sweep(): Promise<string[]> {
      const gone: string[] = [];
      const folders = await fs.readdir(servers, { withFileTypes: true }).catch(() => []);
      for (const folder of folders) {
        if (!folder.isDirectory() || folder.name.startsWith(".")) continue;
        const stamp = await fs.stat(join(used, folder.name)).catch(() => undefined);
        const last = stamp?.mtimeMs ?? (await fs.stat(join(servers, folder.name))).mtimeMs;
        if (now() - last < UNUSED_MS || known.get(folder.name)?.syncing) continue;
        await fs.rm(join(servers, folder.name), { recursive: true, force: true });
        await fs.rm(join(used, folder.name), { force: true });
        known.delete(folder.name);
        gone.push(folder.name);
      }
      return gone;
    },
  };
}

export type RemoteContent = ReturnType<typeof createRemoteContent>;
