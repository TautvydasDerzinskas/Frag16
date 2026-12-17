import { describe, expect, it } from "vitest";
import { csdmStandings } from "./csdmScores";
import { previewPlayers, previewState } from "./preview";
import { scoreRows } from "./scoreboard";

function preview(moment: "csdmScoreboard" | "csdmFreeForAll") {
  const state = previewState(moment, 500);
  const rows = scoreRows(previewPlayers(moment), state.players, state.adminBadges);
  return csdmStandings(rows, state.csdm!.freeForAll);
}

describe("Dead Heat", () => {
  it("shows each side in overall rank order with the player's own row, admins and bots", () => {
    const { left, right, me, count } = preview("csdmScoreboard");
    expect(count).toBe(10);
    expect(left.every(({ row }) => row.team === "T")).toBe(true);
    expect(right.every(({ row }) => row.team === "CT")).toBe(true);
    expect(left[0]).toMatchObject({ rank: 1, row: { name: "Moss" } });
    expect(left[1]?.row.admin).toBe(true);
    expect(me).toMatchObject({ rank: 4, row: { name: "Rook" }, ratio: "2.38" });
    expect([...left, ...right].filter(({ row }) => row.bot)).toHaveLength(2);
  });

  it("continues the individual ranking across both columns in free for all", () => {
    const { left, right, leader, me } = preview("csdmFreeForAll");
    expect(left).toHaveLength(16);
    expect(right).toHaveLength(16);
    expect(leader?.row.frags).toBe(48);
    expect(me?.rank).toBe(4);
    expect(right[0]?.rank).toBe(17);
    expect(right.at(-1)?.rank).toBe(32);
  });

  it("breaks ties by fewer deaths, skips spectators, and leaves K/D empty before a death", () => {
    const info = previewPlayers("csdmScoreboard").slice(0, 4);
    const rows = scoreRows(
      info,
      Object.fromEntries(
        info
          .slice(0, 3)
          .map(({ index }, i) => [
            index,
            { team: i === 1 ? "CT" : "T", frags: 3, deaths: [3, 0, 2][i]!, dead: false, bomb: false, vip: false },
          ]),
      ),
    );
    const { left, right, count } = csdmStandings(rows, true);
    expect(count).toBe(3);
    expect(left.map((p) => p.ratio)).toEqual(["–", "1.50"]);
    expect(right.map((p) => p.ratio)).toEqual(["1.00"]);
    expect(rows.spectators).toHaveLength(1);
    expect(csdmStandings(scoreRows([], {}), true).leader).toBeUndefined();
  });
});
