// What the game reads to join a server, from this computer: the content protocol the play page uses (manifest.json,
// engine/, files/, custom/, packages/content), answered from the client's own game data, Frag16's map pack and the
// server's own files (server-files.ts), the first above the rest, as that server's engine finds them. The window reads
// it through the frag16-content: scheme (main.ts). Two more paths make it a store the join reads by hash
// (lib/game/content/store): hashes.json, every hash this computer holds for the maps asked for so far, and
// by-hash/<sha256>, the bytes. So the loading screen counts nothing as downloaded: it's all here.
import { readFileSync } from "node:fs";
import {
  type ContentHost,
  type ContentReply,
  contentReply,
  createContentHost,
  parseFileList,
} from "@frag16/content/node";
import type { ContentManifest, EngineModuleName } from "@frag16/protocol";

export type ClientData = {
  /** Valve's game data: the folder that holds valve/ and cstrike/. */
  game: string;
  /** Frag16's map pack, laid out as cstrike/, when it's installed. */
  mapPack?: string;
  engine: Record<EngineModuleName, string>;
  extras: Record<string, string>;
  /** The file with the game files any match opens (packages/content data/base-files.txt). */
  baseList: string;
};

export type ServerContent = {
  /** The reply to a request for `path` (relative to the server's content base, decoded) with its query. */
  reply(path: string, query: URLSearchParams): ContentReply;
};

/** The content for each server, by its folder: one content host each, so file hashes are worked out once. */
export function createClientContent(data: ClientData) {
  const base = parseFileList(readFileSync(data.baseList, "utf8"));
  const servers = new Map<string, ServerContent>();

  function forServer(folder: string): ServerContent {
    const known = servers.get(folder);
    if (known) return known;
    const host = createContentHost({
      game: data.game,
      pack: data.mapPack ? [folder, data.mapPack] : [folder],
      // Every one of the server's own files loads before the join, as the play page sends them all.
      server: folder,
      engine: data.engine,
      extras: data.extras,
      base,
      precache: () => [],
    });
    const content = serverContent(host);
    servers.set(folder, content);
    return content;
  }

  return { forServer };
}

/** The replies for one server's content host, with the by-hash store over every manifest it gave. */
export function serverContent(host: ContentHost): ServerContent {
  const byHash = new Map<string, () => ContentReply>();
  const none = new URLSearchParams();

  function remember(manifest: ContentManifest): void {
    for (const [name, module] of Object.entries(manifest.engine))
      byHash.set(module.sha256, () => contentReply(host, `engine/${name}.wasm`, none));
    for (const file of manifest.files) {
      const query = new URLSearchParams({ h: file.sha256 });
      byHash.set(file.sha256, () => contentReply(host, `files/${file.path}`, query));
    }
    for (const file of manifest.custom) byHash.set(file.sha256, () => contentReply(host, `custom/${file.path}`, none));
  }

  return {
    reply(path, query) {
      if (path === "manifest.json") {
        const manifest = host.manifest(query.get("map") ?? "");
        if (!manifest) return { kind: "missing" };
        // A server file the map needs is in its files already (the server's folder is a pack): it loads once.
        const listed = new Set(manifest.files.map((f) => f.path.toLowerCase()));
        const custom = manifest.custom.filter((f) => !listed.has(f.path.toLowerCase()));
        const answer = { ...manifest, custom };
        remember(answer);
        return { kind: "json", body: answer };
      }
      if (path === "hashes.json") return { kind: "json", body: [...byHash.keys()] };
      if (path.startsWith("by-hash/")) return byHash.get(path.slice("by-hash/".length))?.() ?? { kind: "missing" };
      return contentReply(host, path, query);
    },
  };
}

/** The content for each server, made from the same game data and builds. */
export type ClientContent = ReturnType<typeof createClientContent>;
