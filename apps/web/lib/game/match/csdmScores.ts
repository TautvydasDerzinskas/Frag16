import { byScore, type scoreRows } from "./scoreboard";

/** Rank across both sides. In free for all the second column continues the first. */
export function csdmStandings(rows: ReturnType<typeof scoreRows>, freeForAll: boolean) {
  const ranked = [...rows.T, ...rows.CT].sort(byScore).map((row, i) => ({
    row,
    rank: i + 1,
    ratio: row.deaths > 0 ? (row.frags / row.deaths).toFixed(2) : "–",
  }));
  const middle = Math.ceil(ranked.length / 2);
  return {
    left: freeForAll ? ranked.slice(0, middle) : ranked.filter(({ row }) => row.team === "T"),
    right: freeForAll ? ranked.slice(middle) : ranked.filter(({ row }) => row.team === "CT"),
    leader: ranked[0],
    second: ranked[1],
    me: ranked.find(({ row }) => row.me),
    count: ranked.length,
  };
}

export type CsdmStanding = ReturnType<typeof csdmStandings>["left"][number];
