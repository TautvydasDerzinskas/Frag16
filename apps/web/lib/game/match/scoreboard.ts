// Scoreboard rows: the game's player list (names, pings) joined with scores and teams from the server's messages.
import type { PlayerInfo } from "../engine/players";
import type { Player } from "./state";

export type Row = PlayerInfo & Player & { admin: boolean };

export const byScore = (a: Row, b: Row) => b.frags - a.frags || a.deaths - b.deaths || a.index - b.index;

/**
 * The robot marks every bot. Keep its simulated ping when the server supplies one.
 */
export const pingText = ({ ping, bot }: Pick<PlayerInfo, "ping" | "bot">): string =>
  bot && ping <= 5 ? "–" : String(ping);

/** Players of each team, best first (score, then fewer deaths), and the rest as spectators. Pure. */
export function scoreRows(
  info: readonly PlayerInfo[],
  players: Readonly<Record<number, Player>>,
  adminBadges = 0,
  beforeInfection = false,
) {
  const rows = info.map((i): Row => ({
    ...i,
    admin: !i.bot && (adminBadges & (1 << (i.index - 1))) !== 0,
    ...(players[i.index] ?? { team: "UNASSIGNED", frags: 0, deaths: 0, dead: false, bomb: false, vip: false }),
  }));
  return {
    T: rows.filter((r) => !beforeInfection && r.team === "T").sort(byScore),
    CT: rows.filter((r) => r.team === "CT" || (beforeInfection && r.team === "T")).sort(byScore),
    spectators: rows.filter((r) => r.team !== "T" && r.team !== "CT"),
  };
}
