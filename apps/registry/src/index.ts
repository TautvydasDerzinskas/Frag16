// The frag16.com Worker: the registry's API under /api/; Cloudflare serves the site's files (apps/site) for the rest.
// Cron runs the heartbeat every minute.
import { connect } from "cloudflare:sockets";
import { REGISTRY_PATH } from "@frag16/protocol";
import { type Deps, handle } from "./api";
import { sweep } from "./heartbeat";
import { cryptoRandom } from "./ids";
import type { Db } from "./store";

type Env = {
  DB: D1Database;
  /** "1" in local development, where registrations come from 127.0.0.1. */
  ALLOW_PRIVATE?: string;
  /** The site's static files. Cloudflare serves them before the Worker runs, except under /api/. */
  ASSETS?: Fetcher;
};

const deps = (env: Env): Deps => ({
  db: env.DB as unknown as Db,
  dial: (hostname, port) => connect({ hostname, port }),
  random: cryptoRandom,
  now: Date.now,
  allowPrivate: env.ALLOW_PRIVATE === "1",
});

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found.", { status: 404 });
    }
    // The list changes every few minutes and every visitor asks for it: Cloudflare's cache answers most of them.
    if (request.method === "GET" && url.pathname === REGISTRY_PATH) {
      const cache = caches.default;
      const key = new Request(url.origin + REGISTRY_PATH);
      const cached = await cache.match(key);
      if (cached) return cached;
      const response = await handle(request, deps(env));
      ctx.waitUntil(cache.put(key, response.clone()));
      return response;
    }
    return handle(request, deps(env));
  },
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(sweep(deps(env)).then((result) => console.log("heartbeat", JSON.stringify(result))));
  },
} satisfies ExportedHandler<Env>;
