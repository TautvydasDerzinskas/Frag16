import type { Db, Pool, Redis } from "@outpost/db";

/** Shared handles every route needs. Built once in index.ts, injected so tests can swap them. */
export type Ctx = {
  db: Db;
  pool: Pool;
  redis: Redis;
  /** Max entries waiting in the rounds stream before the gateway answers 503 and hosts spool to disk. */
  roundsHighWater: number;
};
