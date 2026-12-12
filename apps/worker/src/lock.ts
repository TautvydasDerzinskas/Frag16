import type { Redis } from "@outpost/db";
import { RK } from "@outpost/db";

/**
 * Lease so that only one worker instance runs a singleton job (sweeper, maintenance) at a time.
 * Jobs are idempotent, so a lease that briefly overlaps on failover is harmless.
 */
export async function holdLease(redis: Redis, name: string, me: string, ttlMs: number): Promise<boolean> {
  const key = RK.lock(name);
  if ((await redis.set(key, me, "PX", ttlMs, "NX")) === "OK") return true;
  if ((await redis.get(key)) !== me) return false;
  await redis.pexpire(key, ttlMs);
  return true;
}
