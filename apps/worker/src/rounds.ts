import type { Pool, Redis } from "@outpost/db";
import { RK } from "@outpost/db";
import { RoundReport } from "@outpost/protocol";
import type { Logger } from "pino";
import type { PoolClient } from "@outpost/db";
import { aggregate, type Incoming, roundKey, type StatRow } from "./aggregate";

type Entry = [id: string, fields: string[]];
type StreamReply = [stream: string, entries: Entry[]][] | null;

const STAT_COLS = [
  ["rounds", "int"],
  ["wins", "int"],
  ["kills", "int"],
  ["deaths", "int"],
  ["headshots", "int"],
  ["damage", "bigint"],
  ["plants", "int"],
  ["defuses", "int"],
  ["points", "bigint"],
] as const;

/** Multi-row upsert driven by unnest(): one statement and one round trip per table per batch. */
function upsertSql(table: "player_stats" | "clan_stats", idCol: "account_id" | "clan_id") {
  const cols = STAT_COLS.map(([c]) => c);
  const params = STAT_COLS.map(([, t], i) => `$${i + 3}::${t}[]`);
  return `INSERT INTO ${table} (${idCol}, period, ${cols.join(", ")}, updated_at)
    SELECT *, now() FROM unnest($1::text[], $2::text[], ${params.join(", ")})
    ON CONFLICT (${idCol}, period) DO UPDATE SET ${cols.map((c) => `${c} = ${table}.${c} + excluded.${c}`).join(", ")}, updated_at = now()`;
}
const PLAYER_UPSERT = upsertSql("player_stats", "account_id");
const CLAN_UPSERT = upsertSql("clan_stats", "clan_id");
const statParams = (rows: StatRow[]) => [
  rows.map((r) => r.id),
  rows.map((r) => r.period),
  ...STAT_COLS.map(([c]) => rows.map((r) => r[c])),
];

/** SQLSTATE classes 22 (data exception) and 23 (constraint violation): the data is bad, not the database. */
const isDataError = (e: unknown) =>
  typeof (e as { code?: unknown })?.code === "string" && /^2[23]/.test((e as { code: string }).code);

export type ConsumerStats = { batches: number; applied: number; duplicates: number; dead: number; applyMs: number };

/**
 * Reads the rounds stream as one consumer of a consumer group. Each batch is applied in a single
 * transaction: claim idempotency keys, store raw reports, add per-account and per-clan deltas.
 * Entries are XACKed only after COMMIT, so a crash replays the batch and the keys absorb it.
 */
export class RoundConsumer {
  readonly stats: ConsumerStats = { batches: 0, applied: 0, duplicates: 0, dead: 0, applyMs: 0 };
  private running = false;
  private lastClaim = 0;

  constructor(
    private readonly o: {
      pool: Pool;
      redis: Redis;
      blocking: Redis;
      log: Logger;
      consumer: string;
      batch: number;
      blockMs: number;
    },
  ) {}

  /** Create the consumer group if missing. Starting at "0" means a re-created group reprocesses
   *  whatever is still in the stream; round_keys makes that safe. */
  private async ensureGroup() {
    await this.o.redis.xgroup("CREATE", RK.rounds, RK.roundsGroup, "0", "MKSTREAM").catch((e: Error) => {
      if (!String(e.message).includes("BUSYGROUP")) throw e;
    });
  }

  async run(): Promise<void> {
    const { blocking, log, consumer, batch, blockMs } = this.o;
    await this.ensureGroup();
    this.running = true;
    let readPending = true; // after (re)start, first finish what this consumer already took
    while (this.running) {
      try {
        if (Date.now() - this.lastClaim > 30_000) await this.claimAbandoned();
        // Id "0" re-reads this consumer's unacknowledged entries (no blocking); ">" waits for new ones.
        const args: (string | number)[] = ["GROUP", RK.roundsGroup, consumer, "COUNT", batch];
        if (!readPending) args.push("BLOCK", blockMs);
        args.push("STREAMS", RK.rounds, readPending ? "0" : ">");
        const reply = (await blocking.call("XREADGROUP", ...args)) as StreamReply;
        const entries = reply?.[0]?.[1] ?? [];
        if (readPending && entries.length === 0) {
          readPending = false;
          continue;
        }
        if (entries.length) await this.process(entries);
      } catch (err) {
        // The stream (and with it the group) disappears if Redis is flushed or restarts without AOF.
        if (String((err as Error)?.message).includes("NOGROUP")) {
          log.warn("consumer group missing; re-creating it");
          await this.ensureGroup().catch(() => {});
          readPending = true;
          continue;
        }
        log.error({ err }, "round batch failed; retrying from pending");
        readPending = true;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }

  stop() {
    this.running = false;
  }

  /** Take over entries another consumer read but never acknowledged (crashed worker). */
  private async claimAbandoned() {
    this.lastClaim = Date.now();
    let cursor = "0-0";
    do {
      const [next, entries] = (await this.o.redis.xautoclaim(
        RK.rounds,
        RK.roundsGroup,
        this.o.consumer,
        60_000,
        cursor,
        "COUNT",
        this.o.batch,
      )) as [string, Entry[]];
      if (entries.length) {
        this.o.log.warn({ count: entries.length }, "claimed abandoned round entries");
        await this.process(entries.filter((e) => e && e[1]));
      }
      cursor = next;
    } while (cursor !== "0-0");
  }

  private async process(entries: Entry[]) {
    const good: Incoming[] = [];
    const dead: { id: string; fields: string[]; error: string }[] = [];
    for (const [id, fields] of entries) {
      const f: Record<string, string> = {};
      for (let i = 0; i < fields.length; i += 2) f[fields[i]!] = fields[i + 1]!;
      try {
        good.push({
          streamId: id,
          report: RoundReport.parse(JSON.parse(f.d ?? "")),
          receivedAt: Number(f.r) || Date.now(),
        });
      } catch (e) {
        dead.push({ id, fields, error: (e as Error).message.slice(0, 500) });
      }
    }
    const t0 = performance.now();
    if (good.length) await this.applyIsolating(good, dead);
    this.stats.applyMs += performance.now() - t0;
    if (dead.length) {
      const m = this.o.redis.multi();
      for (const d of dead)
        m.xadd(RK.roundsDead, "MAXLEN", "~", 100_000, "*", "src", d.id, "err", d.error, ...d.fields);
      await m.exec();
      this.stats.dead += dead.length;
      this.o.log.warn({ count: dead.length, first: dead[0]?.error }, "round entries dead-lettered");
    }
    await this.o.redis.xack(RK.rounds, RK.roundsGroup, ...entries.map(([id]) => id));
    this.stats.batches++;
  }

  /** Apply; if the data (not the database) is at fault, split the batch until the bad report is alone. */
  private async applyIsolating(
    items: Incoming[],
    dead: { id: string; fields: string[]; error: string }[],
  ): Promise<void> {
    try {
      await this.apply(items);
    } catch (e) {
      if (!isDataError(e)) throw e;
      if (items.length === 1) {
        dead.push({
          id: items[0]!.streamId,
          fields: ["d", JSON.stringify(items[0]!.report)],
          error: (e as Error).message,
        });
        return;
      }
      const mid = items.length >> 1;
      await this.applyIsolating(items.slice(0, mid), dead);
      await this.applyIsolating(items.slice(mid), dead);
    }
  }

  private async apply(items: Incoming[]) {
    const unique = [...new Map(items.map((it) => [roundKey(it.report), it])).values()];
    const client = await this.o.pool.connect();
    try {
      await client.query("BEGIN");
      const fresh = await claimKeys(client, unique);
      const todo = unique.filter((it) => fresh.has(roundKey(it.report)));
      if (todo.length) {
        await storeRaw(client, todo);
        const clanOf = await lookupAccounts(client, todo);
        const { players, clans } = aggregate(todo, clanOf);
        if (players.length) await client.query(PLAYER_UPSERT, statParams(players));
        if (clans.length) await client.query(CLAN_UPSERT, statParams(clans));
      }
      await client.query("COMMIT");
      this.stats.applied += todo.length;
      this.stats.duplicates += items.length - todo.length;
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
}

async function claimKeys(client: PoolClient, items: Incoming[]): Promise<Set<string>> {
  const { rows } = await client.query<{ server_id: string; session_id: string; seq: number }>(
    `INSERT INTO round_keys (server_id, session_id, seq, received_at)
     SELECT * FROM unnest($1::text[], $2::text[], $3::int[], $4::timestamptz[])
     ON CONFLICT DO NOTHING
     RETURNING server_id, session_id, seq`,
    [
      items.map((i) => i.report.serverId),
      items.map((i) => i.report.sessionId),
      items.map((i) => i.report.seq),
      items.map((i) => new Date(i.receivedAt)),
    ],
  );
  return new Set(rows.map((r) => roundKey({ serverId: r.server_id, sessionId: r.session_id, seq: r.seq })));
}

async function storeRaw(client: PoolClient, items: Incoming[]) {
  await client.query(
    `INSERT INTO round_reports (server_id, session_id, seq, ended_at, received_at, payload)
     SELECT s, ss, q, e, r, p::jsonb FROM unnest($1::text[], $2::text[], $3::int[], $4::timestamptz[], $5::timestamptz[], $6::text[]) AS t(s, ss, q, e, r, p)`,
    [
      items.map((i) => i.report.serverId),
      items.map((i) => i.report.sessionId),
      items.map((i) => i.report.seq),
      items.map((i) => new Date(i.report.endedAt)),
      items.map((i) => new Date(i.receivedAt)),
      items.map((i) => JSON.stringify(i.report)),
    ],
  );
}

/**
 * Existing accounts among the batch's players and their current clan.
 * TODO(play flow): only count accounts the web actually sent to that server (connection tickets).
 */
async function lookupAccounts(client: PoolClient, items: Incoming[]): Promise<Map<string, string | null>> {
  const ids = [
    ...new Set(items.flatMap((i) => i.report.players.map((p) => p.accountId).filter((x): x is string => !!x))),
  ];
  if (!ids.length) return new Map();
  const { rows } = await client.query<{ id: string; clan_id: string | null }>(
    `SELECT a.id, m.clan_id FROM accounts a LEFT JOIN clan_members m ON m.account_id = a.id WHERE a.id = ANY($1::text[])`,
    [ids],
  );
  return new Map(rows.map((r) => [r.id, r.clan_id]));
}
