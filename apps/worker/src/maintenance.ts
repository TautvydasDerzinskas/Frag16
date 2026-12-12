import type { Pool, Redis } from "@outpost/db";
import { RK } from "@outpost/db";
import { LIMITS } from "@outpost/protocol";

/** Daily raw-round partitions (three days ahead, old ones dropped), plus pruning of expired keys and sessions. */
export async function dailyUpkeep(
  pool: Pool,
  rawRetentionDays: number,
): Promise<{ partitionsDropped: number; keysPruned: number; sessionsPruned: number }> {
  await pool.query(
    `SELECT ensure_round_partition(d::date)
     FROM generate_series((now() AT TIME ZONE 'UTC')::date, (now() AT TIME ZONE 'UTC')::date + 3, interval '1 day') AS d`,
  );
  const dropped = await pool.query<{ n: number }>(
    "SELECT drop_round_partitions_before((now() AT TIME ZONE 'UTC')::date - $1::int) AS n",
    [rawRetentionDays],
  );

  // Keys only need to outlive the oldest report the gateway still accepts.
  const cutoff = new Date(Date.now() - LIMITS.roundMaxAgeMs - 24 * 3600_000);
  let keysPruned = 0;
  for (;;) {
    const r = await pool.query(
      "DELETE FROM round_keys WHERE ctid = ANY(ARRAY(SELECT ctid FROM round_keys WHERE received_at < $1 LIMIT 10000))",
      [cutoff],
    );
    keysPruned += r.rowCount ?? 0;
    if ((r.rowCount ?? 0) < 10000) break;
  }
  const s = await pool.query("DELETE FROM sessions WHERE expires_at < now()");
  return { partitionsDropped: dropped.rows[0]?.n ?? 0, keysPruned, sessionsPruned: s.rowCount ?? 0 };
}

/**
 * Drop stream entries every consumer has acknowledged. The gateway does not cap the stream on
 * XADD (that could drop unprocessed reports); it answers 503 instead when the backlog is too long.
 */
export async function trimRoundsStream(redis: Redis): Promise<void> {
  let groups: unknown[];
  try {
    groups = (await redis.xinfo("GROUPS", RK.rounds)) as unknown[];
  } catch {
    return; // stream not created yet
  }
  const flat = groups.find((g) => (g as unknown[])[1] === RK.roundsGroup) as unknown[] | undefined;
  if (!flat) return;
  const info: Record<string, unknown> = {};
  for (let i = 0; i < flat.length; i += 2) info[String(flat[i])] = flat[i + 1];
  const [pendingCount, oldestPending] = (await redis.xpending(RK.rounds, RK.roundsGroup)) as [number, string | null];
  const safe = pendingCount > 0 && oldestPending ? oldestPending : String(info["last-delivered-id"] ?? "0-0");
  if (safe !== "0-0") await redis.xtrim(RK.rounds, "MINID", "~", safe);
}
