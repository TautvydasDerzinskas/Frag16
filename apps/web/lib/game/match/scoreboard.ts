// Scoreboard rows: the game's player list (names, pings) joined with scores and teams from the server's messages.
import type { PlayerInfo } from "../engine/players";
import type { Player } from "./state";

export type Row = PlayerInfo & Player;

/** Players of each team, best first (score, then fewer deaths), and the rest as spectators. Pure. */
export function scoreRows(info: readonly PlayerInfo[], players: Readonly<Record<number, Player>>) {
  const rows = info.map((i): Row => ({
    ...i,
    ...(players[i.index] ?? { team: "UNASSIGNED", frags: 0, deaths: 0, dead: false, bomb: false, vip: false }),
  }));
  const byScore = (a: Row, b: Row) => b.frags - a.frags || a.deaths - b.deaths || a.index - b.index;
  return {
    T: rows.filter((r) => r.team === "T").sort(byScore),
    CT: rows.filter((r) => r.team === "CT").sort(byScore),
    spectators: rows.filter((r) => r.team !== "T" && r.team !== "CT"),
  };
}
