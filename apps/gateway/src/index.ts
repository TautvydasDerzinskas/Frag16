import { createDb, createPool, createRedis, loadRootEnv } from "@outpost/db";
import { buildApp } from "./app";

loadRootEnv();
const dev = process.env.NODE_ENV !== "production";

const pool = createPool(undefined, 20);
const redis = createRedis("gateway");
const app = await buildApp(
  { db: createDb(pool), pool, redis, roundsHighWater: Number(process.env.ROUNDS_HIGH_WATER ?? 200_000) },
  { logger: { level: process.env.LOG_LEVEL ?? "info", ...(dev ? { transport: { target: "pino-pretty" } } : {}) } },
);

const shutdown = async () => {
  await app.close();
  await Promise.allSettled([pool.end(), redis.quit()]);
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

await app.listen({ host: process.env.GATEWAY_HOST ?? "0.0.0.0", port: Number(process.env.GATEWAY_PORT ?? 4000) });
