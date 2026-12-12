import { and, eq, isNull, schema } from "@outpost/db";
import type { Ctx } from "./context";

const TTL_MS = 30_000;

/** Which serverIds a host owns, cached briefly. Used to check every report and host link. */
export function hostServers(ctx: Ctx) {
  const cache = new Map<string, { ids: Set<string>; exp: number }>();
  return async function owns(hostId: string, serverId: string): Promise<boolean> {
    const now = Date.now();
    let hit = cache.get(hostId);
    if (!hit || hit.exp <= now || !hit.ids.has(serverId)) {
      const rows = await ctx.db
        .select({ id: schema.gameServers.id })
        .from(schema.gameServers)
        .where(and(eq(schema.gameServers.hostId, hostId), isNull(schema.gameServers.delistedAt)));
      hit = { ids: new Set(rows.map((r) => r.id)), exp: now + TTL_MS };
      if (cache.size > 50_000) cache.clear();
      cache.set(hostId, hit);
    }
    return hit.ids.has(serverId);
  };
}
