import "server-only";
import { createDb, createPool, createRedis, type Db, type Pool, type Redis } from "@outpost/db";

type Infra = { pool: Pool; db: Db; redis: Redis };
const g = globalThis as unknown as { __outpostInfra?: Infra };

/** One pool and one Redis connection per server process (survives dev hot reloads). */
export function infra(): Infra {
  if (!g.__outpostInfra) {
    const pool = createPool(undefined, 10);
    g.__outpostInfra = { pool, db: createDb(pool), redis: createRedis("web") };
  }
  return g.__outpostInfra;
}
