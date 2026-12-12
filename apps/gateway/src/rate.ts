import { underLimit } from "@outpost/db";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Ctx } from "./context";

/** Per-host fixed-window limit. Hosts must back off on 429 and honour Retry-After. */
export function perHostLimit(ctx: Ctx, scope: string, max: number, windowSec: number) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!(await underLimit(ctx.redis, scope, req.hostAuth!.hostId, max, windowSec))) {
      return reply.code(429).header("retry-after", String(windowSec)).send({ error: "rate_limited" });
    }
  };
}
