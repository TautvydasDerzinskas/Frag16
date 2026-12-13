import type { RoundReport } from "@outpost/protocol";

type Team = "T" | "CT";
export type SimPlayer = { uid: number; accountId: string | null; team: Team };
const WEAPONS = ["ak47", "m4a1", "awp", "deagle", "usp", "glock18", "famas", "galil", "mp5navy", "hegrenade"];
const REASONS: Record<string, string[]> = {
  T: ["target_bombed", "terrorists_win"],
  CT: ["bomb_defused", "cts_win", "target_saved"],
};

const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;

/** Plausible round: every kill removes a living enemy, so kills, deaths and alive flags agree. */
export function playRound(o: {
  serverId: string;
  sessionId: string;
  seq: number;
  map: string;
  players: SimPlayer[];
  at?: number;
}): RoundReport {
  const stats = new Map(o.players.map((p) => [p.uid, { k: 0, d: 0, hs: 0, dmg: 0, plant: 0, defuse: 0, alive: true }]));
  const alive = (t: Team) => o.players.filter((p) => p.team === t && stats.get(p.uid)!.alive);
  const kills: RoundReport["kills"] = [];
  const duration = 40 + Math.random() * 75;
  let t = 3;
  while (alive("T").length && alive("CT").length && t < duration) {
    t += 1 + Math.random() * 9;
    const killerTeam: Team = Math.random() < 0.5 ? "T" : "CT";
    const killer = pick(alive(killerTeam));
    const victim = pick(alive(killerTeam === "T" ? "CT" : "T"));
    const hs = Math.random() < 0.35;
    const ks = stats.get(killer.uid)!;
    const vs = stats.get(victim.uid)!;
    ks.k++;
    ks.dmg += 100;
    if (hs) ks.hs++;
    vs.d++;
    vs.alive = false;
    kills.push({ t: Math.round(t * 10) / 10, k: killer.uid, v: victim.uid, w: pick(WEAPONS), hs });
  }
  const tAlive = alive("T").length;
  const ctAlive = alive("CT").length;
  let winner: "T" | "CT" = tAlive && !ctAlive ? "T" : ctAlive && !tAlive ? "CT" : Math.random() < 0.5 ? "T" : "CT";
  if (tAlive && Math.random() < 0.4) stats.get(pick(alive("T")).uid)!.plant = 1;
  if (winner === "CT" && ctAlive && Math.random() < 0.3) stats.get(pick(alive("CT")).uid)!.defuse = 1;
  if (!o.players.length) winner = "CT";

  const end = o.at ?? Date.now();
  return {
    serverId: o.serverId,
    sessionId: o.sessionId,
    seq: o.seq,
    map: o.map,
    round: (o.seq % 30) + 1,
    startedAt: new Date(end - duration * 1000).toISOString(),
    endedAt: new Date(end).toISOString(),
    winner,
    reason: pick(REASONS[winner]!),
    players: o.players.map((p) => ({
      uid: p.uid,
      connId: null,
      accountId: p.accountId,
      team: p.team,
      ...stats.get(p.uid)!,
    })),
    kills,
  };
}
