import { describe, expect, it } from "vitest";
import { SPEC } from "../engine/spectator";
import { ADMIN_SLOT } from "./admin";
import { showAdminHint } from "./adminHint";
import type { TeamName } from "./messages";
import { PREVIEW_ME, previewBar, previewState } from "./preview";
import { apply, initialState, type MatchState, watch } from "./state";

const ME = 5;
const ADMIN = 2;

/** Us on `team`, alive with 100 health, with the admin plugin's number for our role; null without the plugin. */
function match(team: TeamName, role: number | null): MatchState {
  let s = apply(initialState(), { name: "TeamInfo", data: { player: ME, team } }, 0);
  s = apply(s, { name: "Health", data: { health: 100 } }, 0);
  return role === null ? s : apply(s, { name: "StatusValue", data: { index: ADMIN_SLOT, value: role } }, 0);
}

/** Killed, with the camera on a teammate. */
function dead(role: number | null): MatchState {
  const s = apply(
    match("CT", role),
    { name: "DeathMsg", data: { killer: 3, victim: ME, headshot: false, weapon: "ak47" } },
    0,
  );
  return watch(s, { mode: SPEC.inEye, target: 7 });
}

describe("the admin menu hint", () => {
  it.each([
    ["moderator", 1, true],
    ["admin", 2, true],
    ["owner", 3, true],
    ["player without a role", 0, false],
    ["player on a server without the admin plugin", null, false],
  ])("for a dead %s", (_, role, shown) => {
    expect(showAdminHint(dead(role), ME, false)).toBe(shown);
  });

  it("shows to a spectating admin, following a player or flying free", () => {
    for (const camera of [
      { mode: SPEC.chaseFree, target: 7 },
      { mode: SPEC.roaming, target: 0 },
    ])
      expect(showAdminHint(watch(match("SPECTATOR", ADMIN), camera), ME, false)).toBe(true);
  });

  it("hides while alive, even before the camera is read as back to playing", () => {
    expect(showAdminHint(match("CT", ADMIN), ME, false)).toBe(false);
    expect(showAdminHint(watch(match("CT", ADMIN), { mode: SPEC.inEye, target: 7 }), ME, false)).toBe(false);
  });

  it("hides while picking a team, or before we know which player is ours", () => {
    const camera = { mode: SPEC.roaming, target: 0 };
    expect(showAdminHint(watch(match("UNASSIGNED", ADMIN), camera), ME, false)).toBe(false);
    expect(showAdminHint(watch(initialState(), camera), ME, false)).toBe(false);
    expect(showAdminHint(dead(ADMIN), null, false)).toBe(false);
  });

  it("hides while the command bar is open", () => {
    expect(showAdminHint(dead(ADMIN), ME, true)).toBe(false);
  });

  it("is in the HUD preview: dead, spectating, and dead on War3FT", () => {
    for (const moment of ["adminDead", "adminSpectate", "adminWar3"] as const) {
      expect(previewBar(moment), moment).toBeNull();
      expect(showAdminHint(previewState(moment, 100_000), PREVIEW_ME, false), moment).toBe(true);
    }
    expect(showAdminHint(previewState("dead", 100_000), PREVIEW_ME, false)).toBe(false);
  });
});
