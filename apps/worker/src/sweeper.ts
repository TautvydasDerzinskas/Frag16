import type { LiveState, Pool, Redis, ServerMeta } from "@outpost/db";
import { RK } from "@outpost/db";
import { LIMITS, type ServerListing, type ServersSnapshot } from "@outpost/protocol";

/**
 * Liveness and the public list. Servers silent for LIMITS.offlineAfterMs drop off the list;
 * after LIMITS.removeAfterMs their live keys are deleted. The list is pre-built into one JSON
 * value so serving it costs a single GET, however many browsers poll it.
 */
export async function sweep(redis: Redis, pool: Pool): Promise<ServersSnapshot> {
  const now = Date.now();

  const gone = await redis.zrangebyscore(RK.srvSeen, "-inf", now - LIMITS.removeAfterMs);
  if (gone.length) {
    const m = redis.multi();
    for (const id of gone) m.del(RK.srv(id));
    m.zrem(RK.srvSeen, ...gone);
    await m.exec();
    await pool.query("UPDATE game_servers SET last_online_at = now() - $2::interval WHERE id = ANY($1::text[])", [
      gone,
      `${LIMITS.removeAfterMs} milliseconds`,
    ]);
  }

  const ids = await redis.zrangebyscore(RK.srvSeen, now - LIMITS.offlineAfterMs, "+inf");
  const p = redis.pipeline();
  for (const id of ids) p.hmget(RK.srv(id), "meta", "st");
  const results = (await p.exec()) ?? [];

  const servers: ServerListing[] = [];
  for (const [err, value] of results) {
    const [metaRaw, stRaw] = (value ?? []) as [string | null, string | null];
    if (err || !metaRaw || !stRaw) continue;
    const meta = JSON.parse(metaRaw) as ServerMeta;
    const st = JSON.parse(stRaw) as LiveState;
    if (st.status !== "online") continue;
    servers.push({
      id: meta.id,
      name: meta.name,
      map: st.map,
      players: Math.min(st.players, st.slots),
      bots: st.bots,
      slots: st.slots,
      password: meta.password,
      tags: meta.tags,
      amxx: st.amxx?.enabled ?? false,
      web: st.linked && meta.bridgePort !== null,
      region: meta.region,
      // Shown only once reachability is verified with A2S (index-todo, section H).
      address: null,
      updatedAt: st.at,
    });
  }
  servers.sort((a, b) => b.players - a.players || a.name.localeCompare(b.name));

  const snapshot: ServersSnapshot = {
    generatedAt: now,
    servers,
    totals: { servers: servers.length, players: servers.reduce((n, s) => n + s.players, 0) },
  };
  await redis.set(RK.snapshot, JSON.stringify(snapshot));
  return snapshot;
}
