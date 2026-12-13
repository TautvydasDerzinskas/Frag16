import { Redis } from "ioredis";
import { requireEnv } from "./env";

export { Redis };

export function createRedis(name: string, url = requireEnv("REDIS_URL")): Redis {
  const redis = new Redis(url, { connectionName: `outpost:${name}`, enableAutoPipelining: true });
  redis.on("error", (err) => console.error(`[redis ${name}]`, err.message)); // ioredis reconnects by itself
  return redis;
}

/** Every Redis key the platform uses, in one place. */
export const RK = {
  /** Stream of accepted round reports, consumed by the worker group below. */
  rounds: "rounds",
  roundsGroup: "agg",
  /** Reports that failed validation or kept failing to apply, kept for inspection. */
  roundsDead: "rounds:dead",
  /** Hash per live server: `meta` (registration) and `st` (latest state message). */
  srv: (id: string) => `srv:${id}`,
  /** Sorted set: server id scored by the time of its last state message (ms). */
  srvSeen: "srv:seen",
  /** Pre-built public server list (JSON), rebuilt every couple of seconds by the worker. */
  snapshot: "srv:snapshot",
  lock: (name: string) => `lock:${name}`,
  rate: (scope: string, key: string) => `rl:${scope}:${key}`,
} as const;

/** Fixed-window rate limit. Returns true while the caller is under `max` hits per `windowSec`. */
export async function underLimit(
  redis: Redis,
  scope: string,
  key: string,
  max: number,
  windowSec: number,
): Promise<boolean> {
  const k = RK.rate(scope, key);
  const [[, hits]] = (await redis.multi().incr(k).expire(k, windowSec, "NX").exec()) as [[null, number], unknown];
  return hits <= max;
}
