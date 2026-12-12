import websocket from "@fastify/websocket";
import Fastify, { type FastifyServerOptions } from "fastify";
import type { Ctx } from "./context";
import { hostAuth } from "./host-auth";
import { hostServers } from "./host-servers";
import { linkRoutes } from "./routes/link";
import { roundRoutes } from "./routes/rounds";
import { serverRoutes } from "./routes/servers";

export async function buildApp(ctx: Ctx, opts: FastifyServerOptions = {}) {
  const app = Fastify({ bodyLimit: 256 * 1024, trustProxy: process.env.TRUST_PROXY === "1", ...opts });
  await app.register(websocket, { options: { maxPayload: 64 * 1024 } });

  const requireHost = hostAuth(ctx);
  const owns = hostServers(ctx);

  app.get("/healthz", async () => ({ ok: true }));
  serverRoutes(app, ctx, requireHost);
  roundRoutes(app, ctx, requireHost, owns);
  const { links } = linkRoutes(app, ctx, requireHost, owns);

  app.get("/metrics/basic", async () => ({ links: links.size }));
  return app;
}
