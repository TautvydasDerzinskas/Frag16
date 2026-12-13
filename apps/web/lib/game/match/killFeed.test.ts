import { describe, expect, it } from "vitest";
import { replacedByUs } from "./attach";
import { feedRow, FEED_MS, type Kill, visibleKills, weaponName, weaponPicture } from "./killFeed";
import type { TeamName } from "./messages";
import { MatchStore } from "./store";
import { SLOTS } from "./zombie";

const kill = (killer: number, victim: number, weapon = "ak47", headshot = false): Kill => ({
  killer,
  victim,
  weapon,
  headshot,
  at: 1000,
});
// Ghost (3) and Viper (4) are terrorists, Rook (5) and Moss (7) counter-terrorists; 9 is watching.
const TEAMS: Record<number, TeamName> = { 3: "T", 4: "T", 5: "CT", 7: "CT", 9: "SPECTATOR" };
const teamOf = (index: number) => TEAMS[index];

describe("kill feed", () => {
  it("takes over the game's kill feed on every server", () => {
    const store = new MatchStore();
    const bytes = Uint8Array.of(3, 7, 0, ...new TextEncoder().encode("ak47"), 0);
    expect(replacedByUs(store, "DeathMsg", bytes)).toBe(true);
    store.dispatch({ name: "StatusValue", data: { index: SLOTS.role, value: 1 } });
    expect(replacedByUs(store, "DeathMsg", bytes)).toBe(true);
  });

  it("shows each entry as long as the game's feed does, the latest five at most", () => {
    const kills: Kill[] = [1, 2, 3, 4, 5, 6].map((n) => ({
      killer: n,
      victim: 9,
      weapon: "ak47",
      headshot: false,
      at: n * 1000,
    }));
    expect(visibleKills(kills, 6000).map((k) => k.killer)).toEqual([2, 3, 4, 5, 6]);
    expect(visibleKills(kills, 1000 + FEED_MS + 1000).map((k) => k.killer)).toEqual([3, 4, 5, 6]);
    expect(visibleKills(kills, 6000 + FEED_MS)).toEqual([]);
    expect([weaponName("ak47"), weaponName("grenade"), weaponName("laser")]).toEqual(["AK-47", "HE", "LASER"]);
  });

  it("names the game's own picture for each weapon, and the skull for anything else", () => {
    expect(weaponPicture("ak47")).toBe("d_ak47");
    expect(weaponPicture("grenade")).toBe("d_grenade");
    for (const odd of ["", "../x", "a b", "x".repeat(33)]) expect(weaponPicture(odd)).toBe("d_skull");
  });

  it("colours names by team, marks our kills gold and our death red, and keeps headshots", () => {
    expect(feedRow(kill(3, 5, "deagle", true), 3, teamOf, false)).toEqual({
      key: "1000:3:5",
      killer: { index: 3, tone: "T" },
      victim: { index: 5, tone: "CT" },
      weapon: "deagle",
      infection: false,
      headshot: true,
      mine: "kill",
    });
    expect(feedRow(kill(5, 3), 3, teamOf, false).mine).toBe("death");
    expect(feedRow(kill(4, 7), 3, teamOf, false).mine).toBeNull();
    expect(feedRow(kill(4, 7), null, teamOf, false).mine).toBeNull();
  });

  it("shows a death no other player caused with the victim alone, never as our kill", () => {
    for (const killer of [0, 3]) {
      const row = feedRow(kill(killer, 3, killer === 0 ? "worldspawn" : "grenade"), 3, teamOf, false);
      expect(row.killer).toBeNull();
      expect(row.mine).toBe("death");
    }
  });

  it("names a team kill's killer in red, but not on Zombie Plague", () => {
    expect(feedRow(kill(3, 4), null, teamOf, false).killer).toEqual({ index: 3, tone: "teamKill" });
    expect(feedRow(kill(3, 4), null, teamOf, true).killer).toEqual({ index: 3, tone: "zombie" });
    // Someone not on a team has no colour.
    expect(feedRow(kill(9, 4), null, teamOf, false).killer).toEqual({ index: 9, tone: null });
  });

  it("shows Zombie Plague's sides, and an infection's victim as the human they were", () => {
    expect(feedRow(kill(5, 3, "m4a1"), null, teamOf, true)).toMatchObject({
      killer: { tone: "human" },
      victim: { tone: "zombie" },
      infection: false,
    });
    // The victim's team already says zombie when the infection arrives.
    expect(feedRow(kill(3, 4, "infection"), 3, teamOf, true)).toMatchObject({
      killer: { tone: "zombie" },
      victim: { tone: "human" },
      infection: true,
      mine: "kill",
    });
  });
});
