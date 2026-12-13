import "server-only";
import { createDb, createPool, createRedis, type Db, type Pool, type Redis } from "@frag16/db";

type Infra = { pool: Pool; db: Db; redis: Redis };
const g = globalThis as unknown as { __frag16Infra?: Infra };

/** One pool and one Redis connection per server process (survives dev hot reloads). */
export function infra(): Infra {
  if (!g.__frag16Infra) {
    const pool = createPool(undefined, 10);
    g.__frag16Infra = { pool, db: createDb(pool), redis: createRedis("web") };
  }
  return g.__frag16Infra;
}
