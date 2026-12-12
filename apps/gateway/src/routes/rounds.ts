import { createGunzip } from "node:zlib";
import { RK } from "@outpost/db";
import { LIMITS, RoundUpload } from "@outpost/protocol";
import type { FastifyInstance } from "fastify";
import type { Ctx } from "../context";
import type { hostAuth } from "../host-auth";
import type { hostServers } from "../host-servers";
import { perHostLimit } from "../rate";

type Rejected = { sessionId: string; seq: number; reason: string };

/**
 * POST /host/v1/rounds: one report or an array (optionally gzip). The gateway only validates and
 * queues; the worker applies stats in batches. Answers 202 with what was queued. Duplicates are
 * queued too and dropped by the worker, so "accepted" means "safe to delete from your spool".
 */
export function roundRoutes(
  app: FastifyInstance,
  ctx: Ctx,
  requireHost: ReturnType<typeof hostAuth>,
  owns: ReturnType<typeof hostServers>,
) {
  app.register(async (scope) => {
    scope.addHook("preParsing", async (req, _reply, payload) => {
      if (req.headers["content-encoding"] !== "gzip") return payload;
      // Fastify checks Content-Length against receivedEncodedLength and bodyLimit against the
      // decoded bytes, so count what actually arrives on the wire.
      const gunzip = Object.assign(createGunzip(), { receivedEncodedLength: 0 });
      payload.on("data", (chunk: Buffer) => {
        gunzip.receivedEncodedLength += chunk.length;
      });
      payload.pipe(gunzip);
      return gunzip;
    });

    scope.post(
      "/host/v1/rounds",
      { bodyLimit: 2 * 1024 * 1024, preHandler: [requireHost, perHostLimit(ctx, "rounds", 600, 60)] },
      async (req, reply) => {
        const parsed = RoundUpload.safeParse(req.body);
        if (!parsed.success) return reply.code(400).send({ error: "invalid", issues: parsed.error.issues.slice(0, 5) });

        // Backpressure: if the worker falls behind, hosts keep reports in their disk spool.
        if ((await ctx.redis.xlen(RK.rounds)) > ctx.roundsHighWater) {
          return reply.code(503).header("retry-after", "30").send({ error: "busy" });
        }

        const { hostId } = req.hostAuth!;
        const now = Date.now();
        const accepted: { sessionId: string; seq: number }[] = [];
        const rejected: Rejected[] = [];
        const tx = ctx.redis.multi();
        for (const r of parsed.data) {
          const ended = Date.parse(r.endedAt);
          let reason: string | null = null;
          if (!(await owns(hostId, r.serverId))) reason = "unknown_server";
          else if (ended < now - LIMITS.roundMaxAgeMs) reason = "too_old";
          else if (ended > now + 5 * 60_000) reason = "clock_ahead";
          if (reason) {
            rejected.push({ sessionId: r.sessionId, seq: r.seq, reason });
            continue;
          }
          tx.xadd(RK.rounds, "*", "h", hostId, "r", String(now), "d", JSON.stringify(r));
          accepted.push({ sessionId: r.sessionId, seq: r.seq });
        }
        if (accepted.length) await tx.exec();
        else tx.discard();
        return reply.code(202).send({ accepted, rejected });
      },
    );
  });
}
