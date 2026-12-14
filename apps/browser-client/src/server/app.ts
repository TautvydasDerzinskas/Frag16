// The service's HTTP side. For each server frag16.com lists, under /servers/<ip>:<port>/: server.json, content/ (the
// game's files) and socket (the game's link). Only the play page's own origins (FRAG16_ORIGINS) may read the answers
// or open a link; the service's own address sends a visitor to the site's server list. The game's files are marked for
// a shared cache (Cloudflare) to keep when they are what their address names (cache.ts); every other answer is fresh.
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import type { ListedServer } from "@frag16/protocol";
import { parseServerAddress, type ServerAddress } from "../contract";
import { clientAddress } from "./address";
import { createFileHashes, keepableFor, sendCacheable } from "./cache";
import type { RemoteContent } from "./content";
import type { Listed } from "./listed";
import { refuse, type Relay } from "./relay";
import type { createStatus } from "./status";

export type AppOptions = {
  origins: readonly string[];
  site: string;
  clientIpHeader: string | undefined;
  listed: Listed;
  status: ReturnType<typeof createStatus>;
  content: RemoteContent;
  relay: Relay;
  /** Whether the game data is in, so joins can be served. */
  ready: () => boolean;
  log?: (line: string) => void;
};

const COMMON: OutgoingHttpHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-cache",
};

const NOT_READY = "play.frag16.com is still getting the game's files ready. Try again in a few minutes.";
const NOT_LISTED = "frag16.com doesn't list this server right now.";

/** A request's path as a server's: its address and the rest after it, or undefined for any other path. */
export function serverRoute(pathname: string): { address: ServerAddress; rest: string } | undefined {
  const match = /^\/servers\/([^/]+)\/(.*)$/.exec(pathname);
  const address = match && parseServerAddress(match[1]!);
  if (!address) return undefined;
  let rest: string;
  try {
    rest = decodeURIComponent(match[2]!);
  } catch {
    return undefined;
  }
  return { address, rest };
}

export function createApp(options: AppOptions) {
  const { origins, site, listed, status, content, relay, ready, log = () => {} } = options;
  const hashes = createFileHashes();

  /** The headers every answer has, with the page's origin allowed to read it when it's one of ours. */
  function headers(req: IncomingMessage): OutgoingHttpHeaders {
    const origin = req.headers.origin;
    return origin && origins.includes(origin)
      ? { ...COMMON, "Access-Control-Allow-Origin": origin, Vary: "Origin" }
      : { ...COMMON, Vary: "Origin" };
  }

  function json(req: IncomingMessage, res: ServerResponse, status: number, body: unknown): void {
    const text = JSON.stringify(body);
    res.writeHead(status, {
      ...headers(req),
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(text),
    });
    res.end(req.method === "HEAD" ? undefined : text);
  }

  async function serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://service");
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        ...headers(req),
        "Access-Control-Allow-Methods": "GET, HEAD",
        "Access-Control-Max-Age": "600",
      });
      return void res.end();
    }
    if (req.method !== "GET" && req.method !== "HEAD") return json(req, res, 405, { error: "Use GET." });
    if (url.pathname === "/") {
      res.writeHead(302, { ...COMMON, Location: `${site}/servers/` });
      return void res.end();
    }
    if (url.pathname === "/healthz") return json(req, res, 200, { ready: ready(), links: relay.size });

    const route = serverRoute(url.pathname);
    if (!route || (route.rest !== "server.json" && !route.rest.startsWith("content/")))
      return json(req, res, 404, { error: "Not found." });
    if (!ready()) return json(req, res, 503, { error: NOT_READY });
    const server: ListedServer | undefined = await listed.find(route.address);
    if (!server) return json(req, res, 404, { error: NOT_LISTED });
    if (route.rest === "server.json") return json(req, res, 200, await status.of(route.address, server));

    const reply = await content.reply(route.address, route.rest.slice("content/".length), url.searchParams);
    await sendCacheable(res, reply, {
      headers: headers(req),
      asked: url.searchParams.get("h"),
      keepable: keepableFor(origins, req.headers.origin),
      hashes,
    });
  }

  return {
    request(req: IncomingMessage, res: ServerResponse): void {
      serve(req, res).catch((error: unknown) => {
        log(`${req.method} ${req.url}: ${(error as Error).message}`);
        if (!res.headersSent) json(req, res, 500, { error: "Something went wrong here. Try again." });
        else res.destroy();
      });
    },

    /** A WebSocket to /servers/<address>/socket from one of our pages, to a listed server: the game's link. */
    upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
      const origin = req.headers.origin;
      const route = serverRoute(new URL(req.url ?? "/", "http://service").pathname);
      if (!route || route.rest !== "socket") return refuse(socket, 404, "Not found");
      if (!origin || !origins.includes(origin)) return refuse(socket, 403, "Only Frag16's play page may link here");
      if (!ready()) return refuse(socket, 503, "Not ready yet");
      listed.find(route.address).then(
        (server) => {
          if (!server) return refuse(socket, 404, "Not listed");
          relay.upgrade(req, socket, head, route.address, clientAddress(req, options.clientIpHeader));
        },
        () => refuse(socket, 502, "The server list didn't load"),
      );
    },
  };
}
