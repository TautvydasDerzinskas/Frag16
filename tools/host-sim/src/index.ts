/**
 * Stand-in for Frag16 Server until the real host side exists. Speaks the same contract:
 * PUT /host/v1/servers/{profileId}, the host link WebSocket, and POST /host/v1/rounds.
 *
 *   npm run sim                      live: 24 servers heartbeat and post a round every ~20 s
 *   npm run sim -- --servers 200     more servers
 *   npm run sim -- --round-every 0   heartbeats only: a live list without writing stats
 *   npm run sim -- --load --duration 30 --concurrency 32
 *                                    blast round reports, then check the totals in Postgres
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { createPool, loadRootEnv } from "@frag16/db";
import { newId, type RoundReport, type ServerRegistration, type WebToHost } from "@frag16/protocol";
import WebSocket from "ws";
import { playRound, type SimPlayer } from "./game";
import { seed, type SimHost } from "./seed";

loadRootEnv();
const { values: args } = parseArgs({
  options: {
    servers: { type: "string", default: "24" },
    hosts: { type: "string", default: "6" },
    accounts: { type: "string", default: "400" },
    "round-every": { type: "string", default: "20" },
    load: { type: "boolean", default: false },
    duration: { type: "string", default: "20" },
    concurrency: { type: "string", default: "16" },
    batch: { type: "string", default: "25" },
    gzip: { type: "boolean", default: true },
  },
});
const GATEWAY = process.env.GATEWAY_URL ?? "http://localhost:4000";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");

const DEFS: [name: string, tags: string[], region: string, map: string, slots: number, base: number][] = [
  ["Nightvision Dust2 24/7", ["NVX"], "Frankfurt", "de_dust2", 32, 29],
  ["Late Night Train", [], "Warsaw", "de_train", 20, 12],
  ["Old School Public #1", [], "Amsterdam", "de_nuke", 32, 26],
  ["Aim Arena | Headshots only", [], "Stockholm", "aim_map", 20, 19],
  ["Office Hostage Rescue", [], "Paris", "cs_office", 24, 17],
  ["Classic Inferno 24/7", [], "Berlin", "de_inferno", 20, 15],
  ["Retro LAN Party EU", [], "Prague", "de_aztec", 16, 14],
  ["Militia Night Ops", [], "Oslo", "cs_militia", 24, 11],
  ["Cobble Crew", [], "Riga", "de_cbble", 20, 10],
  ["Baltic Classic 5v5", ["5v5"], "Vilnius", "de_inferno", 10, 9],
  ["Italy Hostage Classic", [], "Milan", "cs_italy", 20, 8],
  ["Assault Fun Server", [], "Madrid", "cs_assault", 16, 6],
  ["Vertigo Rooftops", [], "Vienna", "de_vertigo", 16, 5],
  ["Beginners Welcome", ["no AWP"], "London", "de_dust", 16, 3],
  ["Chateau Weekend", [], "Brussels", "de_chateau", 12, 2],
  ["Training Ground", [], "Copenhagen", "de_dust", 16, 1],
  ["Siege Tuesdays", [], "Zurich", "cs_siege", 20, 1],
  ["Piranesi Pub", [], "Dublin", "de_piranesi", 16, 0],
  ["Havana Nights", [], "Lisbon", "cs_havana", 20, 0],
  ["Storm Chasers", [], "Helsinki", "de_storm", 12, 0],
  ["Estate Rescue Team", [], "Budapest", "cs_estate", 16, 0],
  ["Torn Classic", [], "Bucharest", "de_torn", 20, 0],
  ["Survivor Squad", [], "Tallinn", "de_survivor", 16, 0],
  ["Airstrip Duel", ["1v1"], "Athens", "de_airstrip", 2, 0],
];
const MAPS = [
  "de_dust2",
  "de_inferno",
  "de_nuke",
  "de_train",
  "de_aztec",
  "cs_office",
  "cs_italy",
  "de_cbble",
  "de_dust",
];

type Sim = {
  profileId: string;
  host: SimHost;
  reg: ServerRegistration;
  serverId: string;
  sessionId: string;
  seq: number;
  map: string;
  base: number;
  players: SimPlayer[];
  amxx: boolean;
};

const rand = (n: number) => Math.floor(Math.random() * n);

async function api(host: SimHost, method: string, path: string, body: unknown, gzip = false): Promise<Response> {
  const json = JSON.stringify(body);
  return fetch(GATEWAY + path, {
    method,
    headers: {
      authorization: `Bearer ${host.token}`,
      "content-type": "application/json",
      ...(gzip ? { "content-encoding": "gzip" } : {}),
    },
    body: gzip ? gzipSync(json) : json,
  });
}

async function register(world: { hosts: SimHost[] }, count: number): Promise<Sim[]> {
  const sims: Sim[] = [];
  for (let i = 0; i < count; i++) {
    const d = DEFS[i % DEFS.length]!;
    const host = world.hosts[i % world.hosts.length]!;
    const reg: ServerRegistration = {
      name: i < DEFS.length ? d[0] : `${d[0]} #${Math.floor(i / DEFS.length) + 1}`,
      gamePort: 27015 + (i % 50),
      bridgePort: i % 7 === 6 ? undefined : 27100 + (i % 50), // a few hosts without the web bridge
      slots: d[4],
      region: d[2],
      tags: d[1],
      password: false,
      appVersion: "sim",
    };
    const profileId = `sim-${i}`;
    const res = await api(host, "PUT", `/host/v1/servers/${profileId}`, reg);
    if (!res.ok) throw new Error(`register ${profileId}: ${res.status} ${await res.text()}`);
    const { serverId } = (await res.json()) as { serverId: string };
    sims.push({
      profileId,
      host,
      reg,
      serverId,
      sessionId: newId("ses"),
      seq: 0,
      map: d[3],
      base: i < DEFS.length ? d[5] : rand(d[4]),
      players: [],
      amxx: i % 3 !== 1,
    });
  }
  return sims;
}

/** Fill the roster toward `target` with a mix of logged-in players and guests, keeping teams even. */
function setRoster(s: Sim, target: number, accounts: string[], taken: Set<string>) {
  while (s.players.length > target) {
    const p = s.players.splice(rand(s.players.length), 1)[0]!;
    if (p.accountId) taken.delete(p.accountId);
  }
  let uid = Math.max(0, ...s.players.map((p) => p.uid));
  while (s.players.length < target) {
    let accountId: string | null = null;
    if (Math.random() < 0.65) {
      for (let tries = 0; tries < 10 && !accountId; tries++) {
        const a = accounts[rand(accounts.length)]!;
        if (!taken.has(a)) accountId = a;
      }
      if (accountId) taken.add(accountId);
    }
    const t = s.players.filter((p) => p.team === "T").length;
    s.players.push({ uid: ++uid, accountId, team: t <= s.players.length - t ? "T" : "CT" });
  }
}

/* ── live mode ──────────────────────────────────────────────────────────── */

async function live(sims: Sim[], accounts: string[], roundEverySec: number) {
  const taken = new Set<string>();
  for (const s of sims) setRoster(s, s.base, accounts, taken);
  const wsUrl = GATEWAY.replace(/^http/, "ws") + "/host/v1/connect";

  const link = (s: Sim) => {
    const ws = new WebSocket(wsUrl, { headers: { authorization: `Bearer ${s.host.token}` } });
    let timer: NodeJS.Timeout | undefined;
    const sendState = () =>
      ws.send(
        JSON.stringify({
          type: "state",
          status: "online",
          map: s.map,
          players: s.players.length,
          slots: s.reg.slots,
          bots: 0,
          roster: [],
          amxx: { enabled: s.amxx, plugins: s.amxx ? ["frag16_link", "frag16_stats", "welcome"] : [] },
        }),
      );
    ws.on("open", () =>
      ws.send(JSON.stringify({ type: "hello", serverId: s.serverId, app: "sim", bridgePort: s.reg.bridgePort })),
    );
    ws.on("message", (raw) => {
      const m = JSON.parse(String(raw)) as WebToHost;
      if (m.type === "welcome") {
        sendState();
        timer = setInterval(() => {
          // drift a little around the server's usual population
          const drift = rand(3) - 1;
          const target = Math.max(
            0,
            Math.min(
              s.reg.slots,
              s.players.length + drift + (s.players.length < s.base ? 1 : s.players.length > s.base + 2 ? -1 : 0),
            ),
          );
          setRoster(s, target, accounts, taken);
          sendState();
        }, m.heartbeatMs);
      } else if (m.type === "ping") ws.send(JSON.stringify({ type: "pong", nonce: m.nonce }));
      else if (m.type === "error") console.warn(`[${s.reg.name}] gateway error`, m);
    });
    ws.on("close", (code, reason) => {
      clearInterval(timer);
      console.warn(`[${s.reg.name}] link closed ${code} ${reason}; reconnecting in 3 s`);
      setTimeout(() => link(s), 3000);
    });
    ws.on("error", () => {});
  };
  for (const s of sims) link(s);

  for (const s of roundEverySec > 0 ? sims : []) {
    const loop = async () => {
      if (s.players.length >= 2) {
        const report = playRound({ ...s, seq: s.seq++ });
        const res = await api(s.host, "POST", "/host/v1/rounds", report, true).catch((e: Error) => e);
        if (res instanceof Error || res.status !== 202)
          console.warn(`[${s.reg.name}] round post failed`, res instanceof Error ? res.message : res.status);
        if (s.seq % 25 === 0) s.map = MAPS[rand(MAPS.length)]!;
      }
      setTimeout(loop, roundEverySec * (0.6 + Math.random() * 0.8) * 1000);
    };
    setTimeout(loop, rand(roundEverySec * 1000));
  }
  console.log(
    `live: ${sims.length} servers linked to ${GATEWAY}, ${roundEverySec > 0 ? `a round every ~${roundEverySec}s each` : "heartbeats only (no rounds)"}. Ctrl+C to stop.`,
  );
}

/* ── load mode ──────────────────────────────────────────────────────────── */

async function load(
  sims: Sim[],
  accounts: string[],
  o: { durationSec: number; concurrency: number; batch: number; gzip: boolean },
) {
  const pool = createPool(undefined, 2);
  const totals = async () =>
    (
      await pool.query<{ rounds: number; kills: number; keys: number }>(
        `SELECT (SELECT coalesce(sum(rounds),0)::bigint FROM player_stats WHERE period='all') AS rounds,
                (SELECT coalesce(sum(kills),0)::bigint FROM player_stats WHERE period='all') AS kills,
                (SELECT count(*)::bigint FROM round_keys) AS keys`,
      )
    ).rows[0]!;
  const before = await totals();
  const taken = new Set<string>();
  for (const s of sims) setRoster(s, 10 + rand(Math.max(1, s.reg.slots - 9)), accounts, taken);

  const expected = { rounds: 0, kills: 0, unique: 0, sent: 0, dupes: 0 };
  const latencies: number[] = [];
  const sentReports: RoundReport[] = [];
  const sentSet = new Set<RoundReport>();
  const stopAt = Date.now() + o.durationSec * 1000;
  let rejected = 0;
  let errors = 0;
  let backoffs = 0;

  const makeBatch = (): { host: SimHost; reports: RoundReport[]; dupes: number } => {
    const s = sims[rand(sims.length)]!;
    const reports: RoundReport[] = [];
    let dupes = 0;
    for (let i = 0; i < o.batch; i++) {
      if (sentReports.length > 100 && Math.random() < 0.05) {
        // resend a report the gateway already accepted: it must not be counted twice
        const old = sentReports[rand(sentReports.length)]!;
        if (sims.find((x) => x.serverId === old.serverId)?.host === s.host) {
          reports.push(old);
          dupes++;
          continue;
        }
      }
      reports.push(playRound({ ...s, seq: s.seq++ }));
    }
    return { host: s.host, reports, dupes };
  };
  /** Count only reports the gateway accepted, like Frag16 Server deleting them from its spool. */
  const accepted = (reports: RoundReport[], dupes: number) => {
    expected.sent += reports.length;
    expected.dupes += dupes;
    for (const r of reports) {
      if (sentSet.has(r)) continue;
      sentSet.add(r);
      sentReports.push(r);
      expected.unique++;
      for (const p of r.players) {
        if (!p.accountId) continue;
        expected.rounds += p.team === "SPEC" ? 0 : 1;
        expected.kills += p.k;
      }
    }
  };

  const t0 = Date.now();
  await Promise.all(
    Array.from({ length: o.concurrency }, async () => {
      while (Date.now() < stopAt) {
        const { host, reports, dupes } = makeBatch();
        // Retry the same batch on 429/503 after Retry-After, as Frag16 Server's disk spool will.
        for (let attempt = 0; attempt < 20; attempt++) {
          const start = performance.now();
          const res = await api(host, "POST", "/host/v1/rounds", reports, o.gzip).catch(() => null);
          latencies.push(performance.now() - start);
          if (res?.status === 202) {
            const body = (await res.json()) as { rejected: unknown[] };
            rejected += body.rejected.length;
            accepted(reports, dupes);
            break;
          }
          if (res?.status === 429 || res?.status === 503) {
            backoffs++;
            await new Promise((r) => setTimeout(r, Math.min(5, Number(res.headers.get("retry-after")) || 1) * 1000));
            continue;
          }
          errors++;
          break;
        }
      }
    }),
  );
  const sendSec = (Date.now() - t0) / 1000;
  latencies.sort((a, b) => a - b);
  const q = (p: number) => Math.round(latencies[Math.floor(latencies.length * p)] ?? 0);
  console.log(
    `sent ${expected.sent} reports (${expected.dupes} deliberate duplicates) in ${sendSec.toFixed(1)}s = ${Math.round(expected.sent / sendSec)}/s · ` +
      `HTTP p50 ${q(0.5)} ms, p95 ${q(0.95)} ms, p99 ${q(0.99)} ms · backoffs (429/503) ${backoffs} · rejected ${rejected} · errors ${errors}`,
  );

  // Wait for the worker to drain, then compare what Postgres added with what we sent.
  let after = await totals();
  const drainStart = Date.now();
  while (after.keys - before.keys < expected.unique && Date.now() - drainStart < 120_000) {
    await new Promise((r) => setTimeout(r, 500));
    after = await totals();
  }
  const e2eSec = (Date.now() - t0) / 1000;
  const got = {
    unique: after.keys - before.keys,
    rounds: after.rounds - before.rounds,
    kills: after.kills - before.kills,
  };
  console.log(
    `drained ${got.unique}/${expected.unique} unique rounds; end to end ${e2eSec.toFixed(1)}s = ${Math.round(got.unique / e2eSec)} rounds/s applied`,
  );
  const ok = got.unique === expected.unique && got.rounds === expected.rounds && got.kills === expected.kills;
  console.log(
    `${ok ? "PASS" : "FAIL"}: player-rounds +${got.rounds} (expected +${expected.rounds}), kills +${got.kills} (expected +${expected.kills})`,
  );
  await pool.end();
  process.exit(ok ? 0 : 1);
}

/* ── main ───────────────────────────────────────────────────────────────── */

const pool = createPool(undefined, 2);
const world = await seed(pool, join(ROOT, ".sim-hosts.json"), Number(args.hosts), Number(args.accounts));
await pool.end();
const sims = await register(world, Number(args.servers));
console.log(`registered ${sims.length} servers on ${world.hosts.length} hosts; ${world.accounts.length} sim accounts`);
if (args.load) {
  await load(sims, world.accounts, {
    durationSec: Number(args.duration),
    concurrency: Number(args.concurrency),
    batch: Number(args.batch),
    gzip: args.gzip,
  });
} else {
  await live(sims, world.accounts, Number(args["round-every"]));
}
