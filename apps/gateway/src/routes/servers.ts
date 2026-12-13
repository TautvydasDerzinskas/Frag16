import { and, count, eq, schema, writeMeta } from "@outpost/db";
import { newId, ProfileId, ServerRegistration } from "@outpost/protocol";
import type { FastifyInstance } from "fastify";
import type { Ctx } from "../context";
import type { hostAuth } from "../host-auth";
import { perHostLimit } from "../rate";

const MAX_SERVERS_PER_HOST = 16;

/** PUT /host/v1/servers/{profileId}: register or update one server. Returns its stable serverId. */
export function serverRoutes(app: FastifyInstance, ctx: Ctx, requireHost: ReturnType<typeof hostAuth>) {
  app.put<{ Params: { profileId: string } }>(
    "/host/v1/servers/:profileId",
    { preHandler: [requireHost, perHostLimit(ctx, "reg", 60, 60)] },
    async (req, reply) => {
      const profile = ProfileId.safeParse(req.params.profileId);
      const body = ServerRegistration.safeParse(req.body);
      if (!profile.success || !body.success) {
        return reply.code(400).send({ error: "invalid", issues: (body.error ?? profile.error)?.issues.slice(0, 5) });
      }
      const { hostId } = req.hostAuth!;
      const s = body.data;
      const t = schema.gameServers;

      const [existing] = await ctx.db
        .select({ id: t.id })
        .from(t)
        .where(and(eq(t.hostId, hostId), eq(t.profileId, profile.data)));
      if (!existing) {
        const [{ n }] = (await ctx.db.select({ n: count() }).from(t).where(eq(t.hostId, hostId))) as [{ n: number }];
        if (n >= MAX_SERVERS_PER_HOST)
          return reply.code(409).send({ error: "too_many_servers", max: MAX_SERVERS_PER_HOST });
      }

      const values = {
        name: s.name,
        gamePort: s.gamePort,
        bridgePort: s.bridgePort ?? null,
        slots: s.slots,
        region: s.region ?? null,
        tags: s.tags,
        password: s.password,
        outpostVersion: s.outpostVersion ?? null,
        updatedAt: new Date(),
      };
      const [row] = await ctx.db
        .insert(t)
        .values({ id: existing?.id ?? newId("srv"), hostId, profileId: profile.data, ...values })
        .onConflictDoUpdate({ target: [t.hostId, t.profileId], set: values })
        .returning({ id: t.id, delistedAt: t.delistedAt });
      if (!row) throw new Error("upsert returned nothing");
      if (row.delistedAt) return reply.code(403).send({ error: "delisted" });

      await writeMeta(ctx.redis, {
        id: row.id,
        hostId,
        name: s.name,
        gamePort: s.gamePort,
        bridgePort: s.bridgePort ?? null,
        slots: s.slots,
        region: s.region ?? null,
        tags: s.tags,
        password: s.password,
        ip: req.ip,
      });
      return { serverId: row.id };
    },
  );
}
