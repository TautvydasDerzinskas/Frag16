// What the window asks of the main process (src/shared/api.ts), answered from this computer: frag16.com's list, each
// server's ping and players, and a join made ready (the server's own files fetched, its content served to the game).
// Electron stays out of it: main.ts gives it Electron's fetch and folders, and wires its answers to IPC.
import { join } from "node:path";
import { buildFiles } from "@frag16/content/node";
import { PACK_FILES } from "../../../server/src/games/cs16/map-pack.ts";
import type { Prepared, ServerListView } from "../shared/api";
import { type Probe, type ProbedPlayer, probe as probeServer, probePlayers } from "./a2s";
import { type ClientContent, createClientContent, type ServerContent } from "./content";
import type { GameFiles } from "./game-files";
import { formatAddress, type Lookup, parseAddress, resolveAddress, type ServerAddress } from "./link";
import { type ClientPaths, serverFolder } from "./paths";
import { type SyncProgress, syncServerFiles } from "./server-files";
import type { ServerListSource } from "./servers";

type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

/** The content without a server, under app://frag16/content/local/: the game data and the map pack, which the
 * launcher's spray picker reads Half-Life's logos from. */
export const LOCAL_CONTENT = "local";

/** Probes out at once: a long list is asked in turns, not with a socket per server at the same moment. */
export const PROBES_AT_ONCE = 16;

/** Runs tasks at most `limit` at once, the rest waiting their turn. */
function inLimit(limit: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    // A slot that frees up passes straight to the next waiting, so a task arriving meanwhile can't take it too.
    if (active < limit) active++;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

export type ClientHostOptions = {
  paths: ClientPaths;
  /** The engine's and the Counter-Strike client's builds, and base-files.txt, where scripts/build.ts put them. */
  build: { engine: string; client: string; baseList: string };
  gameFiles: Pick<GameFiles, "status">;
  list: ServerListSource;
  fetch: Fetch;
  lookup?: Lookup;
  probe?: typeof probeServer;
  players?: typeof probePlayers;
  sync?: typeof syncServerFiles;
};

export function createClientHost(options: ClientHostOptions) {
  const { paths, build, gameFiles, list, fetch, lookup, probe = probeServer, players = probePlayers } = options;
  const sync = options.sync ?? syncServerFiles;
  const limited = inLimit(PROBES_AT_ONCE);
  /** Each prepared server's content, by its folder's name. */
  const contents = new Map<string, ServerContent>();
  let made: { game: string; content: ClientContent } | undefined;

  /** The content for Valve's game data in `game`: made again when the game data moves (a folder chosen, say). */
  function clientContent(game: string): ClientContent {
    if (made?.game === game) return made.content;
    contents.clear();
    const content = createClientContent({
      game,
      mapPack: join(paths.mapPack, PACK_FILES),
      ...buildFiles({ engine: build.engine, client: build.client }),
      baseList: build.baseList,
    });
    made = { game, content };
    return content;
  }

  function address(text: unknown): ServerAddress {
    const parsed = typeof text === "string" ? parseAddress(text) : undefined;
    if (!parsed) throw Error("That isn't a server address.");
    return parsed;
  }

  return {
    /** The content of the prepared server whose folder is named `name`, for app://frag16/content/<name>/. */
    content(name: string): ServerContent | undefined {
      if (name !== LOCAL_CONTENT) return contents.get(name);
      const { game } = gameFiles.status();
      // No server's folder: a name that can't be a server's, as theirs are <ip>_<port>.
      return game ? clientContent(game.folder).forServer(join(paths.servers, LOCAL_CONTENT)) : undefined;
    },

    async list(refresh: boolean): Promise<ServerListView> {
      const result = await list.get(refresh);
      return { ...result, refreshAt: list.refreshAt() };
    },

    async probe(text: unknown): Promise<Probe | null> {
      const { host, port } = address(text);
      return (await limited(() => probe(host, port))) ?? null;
    },

    async players(text: unknown): Promise<ProbedPlayer[] | null> {
      const { host, port } = address(text);
      return (await limited(() => players(host, port))) ?? null;
    },

    /**
     * Gets a join to `text` (host:port) ready: the address resolved, the server's own files fetched into its folder,
     * and its content served. Throws when the game files aren't installed or the address isn't a server's.
     */
    async prepare(
      text: unknown,
      onProgress?: (progress: SyncProgress) => void,
    ): Promise<Prepared & { server: ServerAddress }> {
      const given = address(text);
      const { game, mapPack } = gameFiles.status();
      if (!game || !mapPack) throw Error("The game files aren't installed yet.");
      const server = await resolveAddress(given, lookup);
      const folder = serverFolder(paths, server);
      const [files, answer] = await Promise.all([
        list
          .get()
          .then(({ servers }) => {
            const listed = servers.find((entry) => entry.address === formatAddress(server));
            return sync({
              address: server,
              servicePort: listed ? listed.servicePort : "discover",
              folder,
              fetch,
              onProgress,
            });
          })
          .then(
            (result) => ({ kind: result.kind }),
            (error: unknown) => ({ kind: "failed" as const, message: (error as Error).message }),
          ),
        probe(server.host, server.port),
      ]);
      const name = `${server.host}_${server.port}`;
      contents.set(name, clientContent(game.folder).forServer(folder));
      return {
        server,
        address: formatAddress(server),
        contentBase: `content/${name}/`,
        probe: answer ?? null,
        files,
      };
    },
  };
}

export type ClientHost = ReturnType<typeof createClientHost>;
