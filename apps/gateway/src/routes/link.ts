import { randomBytes } from "node:crypto";
import { eq, markUnlinked, schema, writeState } from "@outpost/db";
import { HostMessage, LIMITS, type WebToHost } from "@outpost/protocol";
import type { FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import type { Ctx } from "../context";
import type { hostAuth } from "../host-auth";
import type { hostServers } from "../host-servers";
import { perHostLimit } from "../rate";

const PING_EVERY_MS = 30_000;
const MIN_STATE_GAP_MS = 1_000;

/**
 * GET /host/v1/connect: one WebSocket per running server. The host says `hello` with its
 * serverId, then sends `state` every LIMITS.heartbeatMs. Later this link also carries WebRTC
 * signaling for browser players (rtc.offer / rtc.answer / peer.*), which is why it exists
 * instead of plain HTTP heartbeats: hosts need no inbound TCP and no TLS certificate.
 *
 * `links` is per gateway instance. With several instances, signaling for a server on another
 * instance will be routed over Redis pub/sub (play-flow milestone).
 */
export function linkRoutes(
  app: FastifyInstance,
  ctx: Ctx,
  requireHost: ReturnType<typeof hostAuth>,
  owns: ReturnType<typeof hostServers>,
) {
  const links = new Map<string, WebSocket>();

  app.get(
    "/host/v1/connect",
    { websocket: true, preValidation: [requireHost, perHostLimit(ctx, "link", 30, 60)] },
    (socket, req) => {
      const { hostId } = req.hostAuth!;
      const log = req.log.child({ hostId });
      let serverId: string | null = null;
      let lastState = 0;
      let awaitingPong: string | null = null;
      let chain: Promise<unknown> = Promise.resolve();

      const send = (m: WebToHost) => socket.readyState === socket.OPEN && socket.send(JSON.stringify(m));
      const helloTimer = setTimeout(() => serverId || socket.close(4000, "hello timeout"), 10_000);
      const pinger = setInterval(() => {
        if (awaitingPong) return socket.terminate();
        awaitingPong = randomBytes(6).toString("hex");
        send({ type: "ping", nonce: awaitingPong });
      }, PING_EVERY_MS);

      async function handle(data: Buffer, isBinary: boolean) {
        if (isBinary) return socket.close(4002, "text frames only");
        let json: unknown;
        try {
          json = JSON.parse(data.toString("utf8"));
        } catch {
          return send({ type: "error", code: "bad_json", message: "Message is not JSON." });
        }
        const parsed = HostMessage.safeParse(json);
        if (!parsed.success) {
          return send({ type: "error", code: "invalid", message: parsed.error.issues[0]?.message ?? "invalid" });
        }
        const msg = parsed.data;

        if (msg.type === "hello") {
          if (serverId) return;
          if (!(await owns(hostId, msg.serverId))) return socket.close(4003, "unknown server");
          serverId = msg.serverId;
          clearTimeout(helloTimer);
          links.get(serverId)?.close(4001, "replaced by a newer link");
          links.set(serverId, socket);
          send({ type: "welcome", serverId, heartbeatMs: LIMITS.heartbeatMs, offlineAfterMs: LIMITS.offlineAfterMs });
          void ctx.db
            .update(schema.hosts)
            .set({ lastSeenAt: new Date() })
            .where(eq(schema.hosts.id, hostId))
            .catch(() => {});
          return;
        }
        if (!serverId) return socket.close(4004, "send hello first");
        if (msg.type === "state") {
          const now = Date.now();
          if (now - lastState < MIN_STATE_GAP_MS) return;
          lastState = now;
          const { type: _type, ...state } = msg;
          await writeState(ctx.redis, serverId, { ...state, at: now, linked: true });
          return;
        }
        if (msg.type === "pong" && msg.nonce === awaitingPong) awaitingPong = null;
      }

      socket.on("message", (data: Buffer, isBinary: boolean) => {
        chain = chain.then(() => handle(data, isBinary)).catch((err) => log.error({ err }, "host link message failed"));
      });
      socket.on("close", () => {
        clearTimeout(helloTimer);
        clearInterval(pinger);
        if (serverId && links.get(serverId) === socket) {
          links.delete(serverId);
          void markUnlinked(ctx.redis, serverId).catch(() => {});
        }
      });
    },
  );

  return { links };
}
