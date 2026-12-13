import { emptyDelta, pointsFor, type RoundReport, type StatDelta } from "@outpost/protocol";

export type Incoming = { streamId: string; report: RoundReport; receivedAt: number };
export type StatRow = StatDelta & { id: string; period: string };

export const roundKey = (r: Pick<RoundReport, "serverId" | "sessionId" | "seq">) =>
  `${r.serverId}|${r.sessionId}|${r.seq}`;

/** UTC month a round counts toward: when it ended, never later than when it arrived. */
export function periodOf(r: Incoming): string {
  return new Date(Math.min(Date.parse(r.report.endedAt), r.receivedAt)).toISOString().slice(0, 7);
}

const STAT_KEYS = ["rounds", "wins", "kills", "deaths", "headshots", "damage", "plants", "defuses", "points"] as const;

function bump(map: Map<string, StatRow>, id: string, period: string, d: StatDelta) {
  const key = `${id}\u0000${period}`;
  let row = map.get(key);
  if (!row) map.set(key, (row = { id, period, ...emptyDelta() }));
  for (const k of STAT_KEYS) row[k] += d[k];
}

/**
 * One account's contribution to one round. A player who reconnected mid-round can appear under
 * two userids; their entries are merged and the round still counts once.
 */
function accountDeltas(report: RoundReport): Map<string, StatDelta> {
  const merged = new Map<string, StatDelta & { team: string | null }>();
  for (const p of report.players) {
    if (!p.accountId) continue;
    let m = merged.get(p.accountId);
    if (!m) merged.set(p.accountId, (m = { ...emptyDelta(), team: null }));
    m.kills += p.k;
    m.deaths += p.d;
    m.headshots += p.hs;
    m.damage += p.dmg;
    m.plants += p.plant;
    m.defuses += p.defuse;
    if (p.team !== "SPEC") m.team = p.team;
  }
  const out = new Map<string, StatDelta>();
  for (const [accountId, m] of merged) {
    const { team, ...d } = m;
    d.rounds = team ? 1 : 0;
    d.wins = team && team === report.winner ? 1 : 0;
    d.points = pointsFor(d);
    out.set(accountId, d);
  }
  return out;
}

/**
 * Turns a batch of new rounds into per-(account, period) and per-(clan, period) increments, for
 * the all-time period and the round's month. Guests and unknown accounts are skipped. Rows come
 * back sorted so concurrent workers always lock stat rows in the same order (no deadlocks).
 *
 * @param clanOf account id → clan id (or null), only for accounts that exist.
 */
export function aggregate(
  rounds: Incoming[],
  clanOf: Map<string, string | null>,
): { players: StatRow[]; clans: StatRow[] } {
  const players = new Map<string, StatRow>();
  const clans = new Map<string, StatRow>();
  for (const r of rounds) {
    const month = periodOf(r);
    for (const [accountId, d] of accountDeltas(r.report)) {
      if (!clanOf.has(accountId)) continue;
      const clan = clanOf.get(accountId);
      for (const period of ["all", month]) {
        bump(players, accountId, period, d);
        if (clan) bump(clans, clan, period, d);
      }
    }
  }
  const sorted = (m: Map<string, StatRow>) =>
    [...m.values()].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : a.period < b.period ? -1 : a.period > b.period ? 1 : 0,
    );
  return { players: sorted(players), clans: sorted(clans) };
}
