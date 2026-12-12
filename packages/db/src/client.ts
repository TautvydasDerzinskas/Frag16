import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { requireEnv } from "./env";
import * as schema from "./schema";

// int8 columns (counts, sums, identity ids) stay far below 2^53, so return them as numbers.
pg.types.setTypeParser(20, (v) => Number(v));

export type Db = NodePgDatabase<typeof schema>;
export type Pool = pg.Pool;

export function createPool(url = requireEnv("DATABASE_URL"), max = 10): pg.Pool {
  const pool = new pg.Pool({ connectionString: url, max, idleTimeoutMillis: 30_000 });
  // An idle client whose connection drops (Postgres restart, failover) emits 'error' on the pool.
  // Without a listener Node treats it as fatal; the pool already discards that client.
  pool.on("error", (err) => console.error("[pg pool] idle client error:", err.message));
  return pool;
}

export function createDb(pool: pg.Pool): Db {
  return drizzle({ client: pool, schema });
}
export type PoolClient = pg.PoolClient;
