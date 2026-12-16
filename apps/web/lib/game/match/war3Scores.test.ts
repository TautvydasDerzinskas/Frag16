import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { replacedByUs } from "./attach";
import { previewPlayers, previewState } from "./preview";
import { scoreRows } from "./scoreboard";
import { MatchStore } from "./store";
import { scoreboardHeroes, WAR3_SCORE_BASE } from "./war3Scores";

const score = (index: number, value: number) => ({ name: "StatusValue" as const, data: { index, value } });

describe("War3FT scoreboard", () => {
  it("uses only the 32 public player slots from the server plugin", () => {
    const source = readFileSync(
      join(import.meta.dirname, "../../../../server/native/plugins/frag16_war3_scores.inc"),
      "utf8",
    );
    expect(source).toContain(`#define WAR3_SCORE_BASE ${WAR3_SCORE_BASE}`);
    const store = new MatchStore();
    for (const index of [64, 65, 96, 97]) {
      expect(replacedByUs(store, "StatusValue", Uint8Array.of(index, 0, 0))).toBe(index === 65 || index === 96);
    }
    store.dispatch(score(65, 0x10));
    store.dispatch(score(96, 0x9a));
    expect(store.get().war3Roster).toEqual({ 1: { race: 1, level: 0 }, 32: { race: 9, level: 10 } });
    expect(store.get().war3).toBeNull();
    expect(store.get().status.values).toEqual({});
  });

  it("distinguishes no race, a level change, a disconnect and a new occupant", () => {
    const store = new MatchStore();
    store.dispatch(score(72, 0));
    expect(store.get().war3Roster?.[8]).toEqual({ race: 0, level: 0 });
    store.dispatch(score(72, 0x34));
    store.dispatch(score(72, 0x35));
    expect(store.get().war3Roster?.[8]).toEqual({ race: 3, level: 5 });
    const same = store.get();
    for (const value of [0x35, -2, 1, 0x2b, 0xa2, 0x131]) store.dispatch(score(72, value));
    expect(store.get()).toBe(same);
    store.dispatch(score(72, -1));
    expect(store.get().war3Roster).toEqual({});
    store.dispatch(score(72, 0x20));
    expect(store.get().war3Roster?.[8]).toEqual({ race: 2, level: 0 });
  });

  it("keeps classic TAB untouched and falls back to our own race on older War3FT servers", () => {
    expect(scoreboardHeroes(null, null, 2)).toBeNull();
    const own = { race: 4, level: 7, xp: 1800, items: [] };
    expect(scoreboardHeroes(null, own, 2)).toEqual({ 2: { race: 4, level: 7 } });
    expect(scoreboardHeroes(null, own, undefined)).toEqual({});
    const roster = { 2: { race: 4, level: 8 } };
    expect(scoreboardHeroes(roster, own, 2)).toBe(roster);
  });

  it("shows both teams by player index after sorting, including dead players and bots", () => {
    const state = previewState("war3Scoreboard", 500);
    const rows = scoreRows(previewPlayers("war3Scoreboard"), state.players, state.adminBadges);
    expect(rows.T).toHaveLength(5);
    expect(rows.CT).toHaveLength(5);
    expect(rows.T[0]).toMatchObject({ name: "Ghost", admin: true });
    expect(rows.CT.some((row) => row.bot)).toBe(true);
    expect(state.war3Roster?.[rows.CT.find((row) => row.dead)!.index]).toEqual({ race: 4, level: 6 });
    expect(state.war3Roster?.[rows.T[0]!.index]).toEqual({ race: 1, level: 10 });
  });
});
