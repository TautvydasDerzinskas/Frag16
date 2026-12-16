import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { replacedByUs } from "./attach";
import { previewPlayers, previewState } from "./preview";
import { scoreRows } from "./scoreboard";
import { MatchStore } from "./store";
import { initialZombie, SLOTS } from "./zombie";
import { zombieBadge, zombieSummary } from "./zombieScores";

const player = { index: 1, dead: false, me: false, team: "T" as const };
it("reads all four badge shorts, including the sign bit and cleared slots", () => {
  const source = readFileSync(
    join(import.meta.dirname, "../../../../server/native/zombie_plague/frag16_zp.sma"),
    "utf8",
  );
  expect(source).toContain(`SLOT_SPECIAL = ${SLOTS.special}`);
  const store = new MatchStore();
  const send = (index: number, value: number) => store.dispatch({ name: "StatusValue", data: { index, value } });
  send(SLOTS.mode, 6);
  for (let group = 0; group < 4; group++) {
    const slot = SLOTS.special + group;
    expect(replacedByUs(store, "StatusValue", Uint8Array.of(slot, 0, 0))).toBe(true);
    send(slot, -16382); // 0xc002, first and last players
    const z = store.get().zombie!;
    const index = group * 8 + 1;
    expect(zombieBadge(z, { ...player, index })).toBe("Nemesis");
    expect(zombieBadge(z, { ...player, index: index + 7, team: "CT" })).toBe("Survivor");
    expect(zombieBadge(z, { ...player, index, dead: true })).toBeUndefined();
    expect(zombieBadge(z, { ...player, index, team: "CT" })).toBeUndefined();
    send(slot, -16382);
    expect(store.get().zombie).toBe(z);
    send(slot, 0);
    expect(zombieBadge(store.get().zombie!, { ...player, index })).toBeUndefined();
  }
  expect(store.get().status.values).toEqual({});
});

it("uses the older server's round pick only for the matching side and round", () => {
  const z = { ...initialZombie(), picked: 1, mode: "infection" as const };
  expect(zombieBadge(z, player)).toBe("First zombie");
  expect(zombieBadge(z, { ...player, team: "CT" })).toBeUndefined();
  expect(zombieBadge({ ...z, mode: null }, player)).toBeUndefined();
  expect(zombieBadge({ ...z, mode: "plague", role: "survivor" }, { ...player, team: "CT", me: true })).toBe("Survivor");
});

it("groups humans together until infection and counts living players only in the balance", () => {
  const z = { ...initialZombie(), humans: 8, countdown: 6 };
  const summary = zombieSummary(z);
  expect(summary).toEqual({ round: "Infection in 6s", beforeInfection: true, percent: 0 });
  const state = previewState("zombieScoreboard", 500);
  expect(state.war3Roster).toBeNull();
  expect(state.zombie?.mode).toBe("plague");
  const rows = scoreRows(previewPlayers("zombieScoreboard"), state.players, 0, summary.beforeInfection);
  expect(rows.T).toHaveLength(0);
  expect(rows.CT).toHaveLength(10);
  expect(zombieSummary({ ...z, mode: "swarm", humans: 6, zombies: 2 })).toEqual({
    round: "Swarm",
    beforeInfection: false,
    percent: 25,
  });
  expect(zombieSummary(initialZombie()).percent).toBeNull();
});
