import { describe, expect, it } from "vitest";
import { SPEC } from "../engine/spectator";
import { decode, MessageReader } from "./messages";
import { PREVIEW_ME, previewState } from "./preview";
import { apply, initialState, type MatchState, watch } from "./state";
import { watchedZombie, watching } from "./watching";
import { SLOTS } from "./zombie";

const ME = 5;
const NAMES: Record<number, string> = { 5: "Rook", 7: "Moss", 8: "Viper" };
const nameOf = (index: number) => NAMES[index];

/** Us (5) and Moss (7) on T, Viper (8) on CT. */
function match(): MatchState {
  let s = initialState();
  for (const [player, team] of [
    [ME, "T"],
    [7, "T"],
    [8, "CT"],
  ] as const)
    s = apply(s, { name: "TeamInfo", data: { player, team } }, 0);
  return s;
}

describe("the label a dead player or spectator sees", () => {
  it("reads the watched player's health as the server reports it", () => {
    expect(decode.SpecHealth(new MessageReader(Uint8Array.of(64)))).toEqual({ health: 64 });
    expect(decode.SpecHealth2(new MessageReader(Uint8Array.of(73, 8)))).toEqual({ health: 73, player: 8 });
  });

  it("names the player watched, in their team's colour, with their health", () => {
    let s = watch(match(), { mode: SPEC.inEye, target: 7 });
    // The camera moves to Moss (SpecHealth2), who then takes damage (SpecHealth, for whoever is watched).
    s = apply(s, { name: "SpecHealth2", data: { health: 100, player: 7 } }, 0);
    expect(watching(s, ME, nameOf)).toEqual({ kind: "player", name: "Moss", team: "T", health: 100, bomb: null });
    s = apply(s, { name: "SpecHealth", data: { health: 64 } }, 0);
    expect(watching(s, ME, nameOf)).toEqual({ kind: "player", name: "Moss", team: "T", health: 64, bomb: null });
    // On to Viper, whose health hasn't come yet; then Viper falls.
    s = watch(s, { mode: SPEC.chaseFree, target: 8 });
    expect(watching(s, ME, nameOf)).toEqual({ kind: "player", name: "Viper", team: "CT", health: null, bomb: null });
    s = apply(s, { name: "DeathMsg", data: { killer: 7, victim: 8, headshot: false, weapon: "ak47" } }, 0);
    expect(watching(s, ME, nameOf)).toMatchObject({ name: "Viper", health: 0 });
  });

  it("follows the C4 carrier across cameras, drops and pickups without transferring a stale icon", () => {
    const carrier = (bomb: boolean) => ({
      name: "ScoreAttrib" as const,
      data: { player: 7, dead: false, bomb, vip: false },
    });
    let s = watch(match(), { mode: SPEC.inEye, target: 7 });
    s = apply(s, carrier(true), 0);
    expect(watching(s, ME, nameOf)).toMatchObject({ name: "Moss", bomb: "carrying" });
    s = apply(s, { name: "StatusIcon", data: { icon: "c4", status: 2 } }, 0);
    expect(watching(s, ME, nameOf)).toMatchObject({ bomb: "in-zone" });
    for (const mode of [SPEC.chaseFree, SPEC.chaseLocked, SPEC.mapChase]) {
      expect(watching(watch(s, { mode, target: 7 }), ME, nameOf)).toMatchObject({ bomb: "carrying" });
    }
    const other = apply(s, { name: "TeamInfo", data: { player: 8, team: "T" } }, 0);
    expect(watching(watch(other, { mode: SPEC.inEye, target: 8 }), ME, nameOf)).toMatchObject({ bomb: null });
    expect(watching(watch(s, { mode: SPEC.roaming, target: 7 }), ME, nameOf)).toEqual({ kind: "free" });
    // Dead players receive the carrier flag clearing even when the drop coordinates go only to living teammates.
    s = apply(s, carrier(false), 0);
    expect(watching(s, ME, nameOf)).toMatchObject({ bomb: null });
    s = apply(s, carrier(true), 0);
    expect(watching(s, ME, nameOf)).toMatchObject({ bomb: "in-zone" });
    const death = apply(s, { name: "DeathMsg", data: { killer: 8, victim: 7, headshot: false, weapon: "usp" } }, 0);
    expect(watching(death, ME, nameOf)).toMatchObject({ health: 0, bomb: null });
    const plant = apply(s, { name: "BombDrop", data: { x: 10, y: 20, z: 0, planted: true } }, 0);
    expect(watching(plant, ME, nameOf)).toMatchObject({ bomb: null });
  });

  it("shows C4 in the spectator preview and keeps the enemy scoreboard flag private", () => {
    const s = previewState("deadBomb", 100_000);
    expect(watching(s, PREVIEW_ME, nameOf)).toMatchObject({ name: "Moss", bomb: "carrying" });
    const chase = watch(s, { mode: SPEC.chaseLocked, target: 7 });
    expect(watching(chase, 8, nameOf)).toMatchObject({ bomb: null });
    const spectator = apply(chase, { name: "TeamInfo", data: { player: 8, team: "SPECTATOR" } }, 0);
    expect(watching(spectator, 8, nameOf)).toMatchObject({ bomb: "carrying" });
  });

  it("on Zombie Plague, gives the player watched's role and real health once the bridge has sent them", () => {
    const slot = (index: number, v: number) => ({ name: "StatusValue" as const, data: { index, value: v } });
    let s = watch(match(), { mode: SPEC.inEye, target: 7 });
    // The game's own health message stops at 255.
    s = apply(s, { name: "SpecHealth2", data: { health: 255, player: 7 } }, 0);
    expect(watchedZombie(s)).toBeNull();
    for (const [index, v] of [
      [SLOTS.watched, 7],
      [SLOTS.watchedRole, 2],
      [SLOTS.watchedHealth, 1240],
      [SLOTS.watchedMaxHealth, 1800],
    ] as const)
      s = apply(s, slot(index, v), 0);
    expect(watchedZombie(s)).toEqual({ player: 7, role: "zombie", health: 1240, maxHealth: 1800, armor: 0 });
    expect(watching(s, ME, nameOf)).toMatchObject({ name: "Moss", health: 1240 });
    // The camera moves on before the bridge does, or flies free: nothing to show for it yet.
    expect(watchedZombie(watch(s, { mode: SPEC.inEye, target: 8 }))).toBeNull();
    expect(watchedZombie(watch(s, { mode: SPEC.roaming, target: 7 }))).toBeNull();
    // The bridge says no one alive is watched.
    s = apply(apply(s, slot(SLOTS.watched, 0), 0), slot(SLOTS.watchedRole, 0), 0);
    expect(watchedZombie(s)).toBeNull();
  });

  it("says the camera flies free when it follows no one", () => {
    expect(watching(watch(match(), { mode: SPEC.roaming, target: 0 }), ME, nameOf)).toEqual({ kind: "free" });
    expect(watching(watch(match(), { mode: SPEC.mapFree, target: 7 }), ME, nameOf)).toEqual({ kind: "free" });
  });

  it("shows nothing while playing, or while picking a team", () => {
    expect(watching(match(), ME, nameOf)).toBeNull();
    expect(watching(watch(match(), { mode: SPEC.roaming, target: 0 }), 9, nameOf)).toBeNull();
    const picking = apply(
      watch(match(), { mode: SPEC.roaming, target: 0 }),
      { name: "TeamInfo", data: { player: ME, team: "UNASSIGNED" } },
      0,
    );
    expect(watching(picking, ME, nameOf)).toBeNull();
  });

  it("changes the state only when the camera or a health changes", () => {
    const s = watch(match(), { mode: SPEC.inEye, target: 7 });
    expect(watch(s, { mode: SPEC.inEye, target: 7 })).toBe(s);
    const healthy = apply(s, { name: "SpecHealth2", data: { health: 90, player: 7 } }, 0);
    expect(apply(healthy, { name: "SpecHealth", data: { health: 90 } }, 0)).toBe(healthy);
    // SpecHealth with no one watched has no one to belong to.
    const nobody = watch(match(), { mode: SPEC.roaming, target: 0 });
    expect(apply(nobody, { name: "SpecHealth", data: { health: 50 } }, 0)).toBe(nobody);
  });
});
