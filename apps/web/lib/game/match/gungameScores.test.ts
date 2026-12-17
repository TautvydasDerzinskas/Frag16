import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { replacedByUs } from "./attach";
import { GG_SCORE_BASE, isGunGameScore, raceRows } from "./gungameScores";
import { decode, MessageReader } from "./messages";
import { previewPlayers, previewState } from "./preview";
import { scoreRows } from "./scoreboard";
import { MatchStore } from "./store";

describe("GunGame Grid", () => {
  it("takes exactly the plugin's 32 public slots, including indices above 127", () => {
    const source = readFileSync(
      join(import.meta.dirname, "../../../../server/native/plugins/frag16_gungame.sma"),
      "utf8",
    );
    expect(source).toContain(`#define GG_SCORE_BASE ${GG_SCORE_BASE}`);
    const store = new MatchStore();
    expect(isGunGameScore(137)).toBe(false); // CSDM's mode follows the last player.
    expect(isGunGameScore(138)).toBe(false); // Classic warmup clock.
    for (const index of [104, 105, 136, 139]) {
      expect(replacedByUs(store, "StatusValue", Uint8Array.of(index, 0, 0))).toBe(index === 105 || index === 136);
    }
    const send = (slot: number, value: number) =>
      store.dispatch({
        name: "StatusValue",
        data: decode.StatusValue(new MessageReader(Uint8Array.of(slot, value, value >> 8))),
      });
    send(105, (23 << 10) | (29 << 5));
    const last = (1 << 10) | (17 << 5) | 31;
    send(136, last);
    expect(store.get().gunGameRoster).toEqual({
      1: { level: 23, weapon: 29, place: 1 },
      32: { level: 1, weapon: 17, place: 32 },
    });
    expect(store.get().status.values).toEqual({});
    expect(store.get().gunGame).toBeNull();
    const before = store.get();
    for (const value of [last, -1, 1, 1 << 10]) send(136, value);
    expect(store.get()).toBe(before);
    send(136, 0);
    expect(store.get().gunGameRoster[32]).toBeUndefined();
    send(136, (2 << 10) | (16 << 5) | 1);
    expect(store.get().gunGameRoster[32]).toEqual({ level: 2, weapon: 16, place: 2 });
  });

  it("ranks both sides together by server place, keeping bots, admins and our own row", () => {
    const state = previewState("gunGameScoreboard", 500);
    const rows = scoreRows(previewPlayers("gunGameScoreboard"), state.players, state.adminBadges);
    const racers = raceRows([...rows.T, ...rows.CT], state.gunGameRoster, state.gunGame!);
    expect(racers.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(racers[0]).toMatchObject({ row: { name: "Moss" }, weapon: "Knife", level: 23 });
    expect(racers[1]?.row.admin).toBe(true);
    expect(racers[3]).toMatchObject({ row: { name: "Rook", me: true }, weapon: "AK-47", level: 16 });
    expect(racers.filter((r) => r.row.bot)).toHaveLength(2);
    const tied = raceRows(
      rows.T.map((row) => ({ ...row, frags: row.index })),
      Object.fromEntries(rows.T.map((row, i) => [row.index, { level: 1, place: i + 1, weapon: 17 }])),
      state.gunGame!,
    );
    expect(tied.map((r) => r.row.index)).toEqual(rows.T.map((r) => r.index));
  });

  it("uses only the leader and our card on older servers", () => {
    const state = previewState("gunGame", 500);
    const rows = scoreRows(previewPlayers("gunGame"), state.players);
    const racers = raceRows([...rows.T, ...rows.CT], state.gunGameRoster, state.gunGame!);
    expect(racers[0]).toMatchObject({ place: 1, level: 19, weapon: undefined });
    expect(racers[1]).toMatchObject({ place: null, level: 16, weapon: "AK-47" });
    expect(racers[2]).toMatchObject({ place: null, level: 0, weapon: undefined });
  });

  it("does not award first place twice while the leader and standings update", () => {
    const state = previewState("gunGameScoreboard", 500);
    const rows = scoreRows(previewPlayers("gunGameScoreboard"), state.players);
    const racers = raceRows([...rows.T, ...rows.CT], { 1: { level: 23, weapon: 29, place: 1 } }, state.gunGame!);
    expect(racers.filter((r) => r.place === 1).map((r) => r.row.index)).toEqual([1]);
  });
});
