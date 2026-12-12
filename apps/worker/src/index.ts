import { hostname } from "node:os";
import { createPool, createRedis, loadRootEnv, RK } from "@outpost/db";
import { pino } from "pino";
import { holdLease } from "./lock";
import { dailyUpkeep, trimRoundsStream } from "./maintenance";
import { RoundConsumer } from "./rounds";
import { sweep } from "./sweeper";

loadRootEnv();
const dev = process.env.NODE_ENV !== "production";
const log = pino({ level: process.env.LOG_LEVEL ?? "info", ...(dev ? { transport: { target: "pino-pretty" } } : {}) });
const me = `${hostname()}-${process.pid}`;

const pool = createPool(undefined, 8);
const redis = createRedis("worker");
const blocking = createRedis("worker-xread"); // XREADGROUP BLOCK needs its own connection

const consumer = new RoundConsumer({
  pool,
  redis,
  blocking,
  log,
  consumer: me,
  batch: Number(process.env.WORKER_BATCH ?? 500),
  blockMs: Number(process.env.WORKER_BLOCK_MS ?? 250),
});

const timers: NodeJS.Timeout[] = [];
function every(ms: number, name: string, fn: () => Promise<unknown>) {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (err) {
      log.error({ err }, `${name} failed`);
    } finally {
      busy = false;
    }
  };
  void tick();
  timers.push(setInterval(tick, ms));
}

every(2_000, "sweeper", async () => {
  if (await holdLease(redis, "sweeper", me, 6_000)) await sweep(redis, pool);
});
every(10_000, "stream trim", async () => {
  if (await holdLease(redis, "trim", me, 30_000)) await trimRoundsStream(redis);
});
every(3_600_000, "upkeep", async () => {
  if (await holdLease(redis, "upkeep", me, 600_000)) {
    log.info(await dailyUpkeep(pool, Number(process.env.RAW_ROUNDS_RETENTION_DAYS ?? 14)), "upkeep done");
  }
});

let last = { ...consumer.stats };
every(10_000, "metrics", async () => {
  const s = consumer.stats;
  const applied = s.applied - last.applied;
  const batches = s.batches - last.batches;
  if (batches > 0) {
    log.info(
      {
        roundsPerSec: Math.round(applied / 10),
        applied,
        duplicates: s.duplicates - last.duplicates,
        dead: s.dead - last.dead,
        batches,
        avgBatchMs: Math.round((s.applyMs - last.applyMs) / batches),
        backlog: await redis.xlen(RK.rounds),
      },
      "rounds",
    );
  }
  last = { ...s };
});

const shutdown = async () => {
  log.info("shutting down");
  consumer.stop();
  for (const t of timers) clearInterval(t);
  blocking.disconnect();
  await Promise.allSettled([pool.end(), redis.quit()]);
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

log.info({ consumer: me }, "worker started");
await consumer.run();
