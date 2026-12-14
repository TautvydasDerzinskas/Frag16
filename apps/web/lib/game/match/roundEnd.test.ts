import { describe, expect, it } from "vitest";
import { parseRoundStats, ROUND_END_JOIN_MS, roundResult } from "./roundEnd";
import { initialState, withRoundEnd } from "./state";

// StatsX's round-end block as format_roundend_hudstats builds it from its English words (statsx.txt): the awards,
// a gap, then the teams and the totals.
const BLOCK =
  "Most damage done by: Moss\n5 hit(s) / 312 dmg -- 62.00% eff. / 38.46% acc.\n" +
  "Best score: Big Ghost\n3 kill(s) / 2 hs -- 71.43% eff. / 45.00% acc.\n\n\n" +
  "TERRORIST 4 / 58.33% eff. / 31.25% acc.\nCT 2 / 41.67% eff. / 27.12% acc.\nTotal: 6 kill(s) / 3 hs -- 22 Hits / 71 shot(s)\n";

describe("round end", () => {
  it("reads who won a round, and how, from the game's centre message", () => {
    expect(roundResult("#Terrorists_Win")).toEqual({ winner: "T", title: "Terrorists win", reason: null });
    expect(roundResult("#CTs_Win")).toMatchObject({ winner: "CT", reason: null });
    expect(roundResult("#Target_Bombed")).toMatchObject({ winner: "T", reason: "Target bombed" });
    expect(roundResult("#Bomb_Defused")).toMatchObject({ winner: "CT", reason: "Bomb defused" });
    expect(roundResult("#Target_Saved")).toMatchObject({ winner: "CT", reason: "Target saved" });
    expect(roundResult("#All_Hostages_Rescued")).toMatchObject({ winner: "CT" });
    expect(roundResult("#VIP_Assassinated")).toMatchObject({ winner: "T" });
    expect(roundResult("#Round_Draw")).toMatchObject({ winner: null, title: "Round draw" });
    expect(roundResult("#terrorists_win")?.winner).toBe("T");
    // Other centre messages, and plain text, aren't a round's end.
    for (const other of ["#Bomb_Planted", "#Cant_buy", "Terrorists_Win", ""])
      expect(roundResult(other), other).toBeNull();
  });

  it("reads StatsX's round-end block: the awards, the teams and the totals", () => {
    expect(parseRoundStats(BLOCK)).toEqual({
      best: { name: "Big Ghost", kills: 3, headshots: 2 },
      damage: { name: "Moss", hits: 5, damage: 312 },
      teams: {
        T: { score: 4, efficiency: 58.33, accuracy: 31.25 },
        CT: { score: 2, efficiency: 41.67, accuracy: 27.12 },
      },
      total: { kills: 6, headshots: 3, hits: 22, shots: 71 },
    });
  });

  it("takes whichever parts the server turns on, and leaves any other HUD text alone", () => {
    const teamsOnly = "\n\n\n\n\n\nTERRORIST 4 / 58.33% eff. / 31.25% acc.\nCT 2 / 41.67% eff. / 27.12% acc.\n";
    expect(parseRoundStats(teamsOnly)).toMatchObject({
      best: null,
      damage: null,
      teams: { T: { score: 4 } },
      total: null,
    });
    for (const other of ["Round 3 of 30", "Best score: Moss", "Moss: Multi-Kill!", ""])
      expect(parseRoundStats(other), other).toBeNull();
  });

  it("puts the result and StatsX's block, a moment apart in either order, into one round's end", () => {
    const result = roundResult("#Terrorists_Win")!;
    const stats = parseRoundStats(BLOCK)!;
    const one = withRoundEnd(withRoundEnd(initialState(), { stats }, 1000), { result }, 1400);
    expect(one.roundEnd).toEqual({ id: 1, at: 1000, result, stats });
    // The next round's end starts afresh.
    const next = withRoundEnd(one, { result: roundResult("#CTs_Win")! }, 1000 + ROUND_END_JOIN_MS);
    expect(next.roundEnd).toMatchObject({ id: 2, at: 1000 + ROUND_END_JOIN_MS, result: { winner: "CT" }, stats: null });
  });

  it("keeps the round's end when StatsX shows its block again at the next spawn", () => {
    const result = roundResult("#Terrorists_Win")!;
    const ended = withRoundEnd(
      withRoundEnd(initialState(), { result }, 1000),
      { stats: parseRoundStats(BLOCK)! },
      1300,
    );
    // Players spawn five seconds on, and StatsX shows each the same block for the rest of its time.
    expect(withRoundEnd(ended, { stats: parseRoundStats(BLOCK)! }, 6300)).toBe(ended);
    // The next round's block has the new score, and is that round's end.
    const next = parseRoundStats(BLOCK.replace("TERRORIST 4", "TERRORIST 5"))!;
    expect(withRoundEnd(ended, { stats: next }, 60_000).roundEnd).toMatchObject({ id: 2, result: null, stats: next });
  });
});
