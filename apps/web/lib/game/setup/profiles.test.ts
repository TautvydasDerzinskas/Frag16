import { describe, expect, it } from "vitest";
import {
  AVATAR_COLOURS,
  byCreated,
  freeColour,
  initials,
  joinPassword,
  nameTaken,
  newProfile,
  newProfileId,
  parseProfile,
  passwordProblem,
  type PlayerProfile,
  PROFILE_ID,
  serializeProfile,
} from "./profiles";
import { defaultSetup, withSetting } from "./setup";

const bytes = (start: number) => (n: number) => Uint8Array.from({ length: n }, (_, i) => start + i);
const roundTrip = (p: PlayerProfile) => parseProfile(p.id, JSON.parse(serializeProfile(p)));

describe("player profiles", () => {
  it("keeps flag sharing per profile and opts out for legacy, malformed and copied settings", () => {
    const player = newProfile("one", "One", [], 1);
    expect(player.setup.flag).toBe("hidden");
    for (const flag of ["auto", "LT", "hidden"]) {
      player.setup.flag = flag;
      expect(roundTrip(player)?.setup.flag).toBe(flag);
      expect(newProfile("two", "Two", [player], 2, player.setup).setup.flag).toBe("hidden");
    }
    player.setup.flag = 'LT";quit';
    expect(roundTrip(player)?.setup.flag).toBe("hidden");
    expect(parseProfile("old", { v: 1, setup: {} })?.setup.flag).toBe("hidden");
  });

  it("makes IDs that can name storage keys, different each time", () => {
    const id = newProfileId(bytes(0));
    expect(id).toBe("ABCDEFGHIJKL");
    expect(PROFILE_ID.test(id)).toBe(true);
    expect(PROFILE_ID.test(newProfileId())).toBe(true);
    expect(newProfileId()).not.toBe(newProfileId());
  });

  it("starts a profile with the default setup, its own avatar colour, and no password", () => {
    const dad = newProfile("dad", "Dad", [], 1000);
    expect(dad).toEqual({
      id: "dad",
      avatar: { kind: "initials", colour: "sand" },
      setup: defaultSetup("Dad"),
      password: { kind: "none" },
      created: 1000,
      used: 1000,
    });
    const kid = newProfile("kid", "Kiddo", [dad], 2000);
    expect(kid.avatar.colour).toBe("sky");
  });

  it("can start from another profile's setup, under its own name", () => {
    const tuned = { ...withSetting(defaultSetup("Dad"), "shadows", true), fps: true };
    const copy = newProfile("kid", "Kiddo", [], 0, tuned);
    expect(copy.setup).toEqual({ ...tuned, name: "Kiddo" });
    expect(tuned.name).toBe("Dad");
  });

  it("gives every profile a colour of its own until they run out", () => {
    const taken = AVATAR_COLOURS.map((c, i) => ({
      ...newProfile(`p${i}`, `Player ${i}`, [], i),
      avatar: { kind: "initials" as const, colour: c.id },
    }));
    expect(freeColour(taken.slice(0, 3))).toBe(AVATAR_COLOURS[3].id);
    expect(freeColour(taken)).toBe(AVATAR_COLOURS[0].id);
  });

  it("draws initials from the name's words", () => {
    expect(initials("Viper")).toBe("V");
    expect(initials("dark knight")).toBe("DK");
    expect(initials("[FR] Big Mo")).toBe("FB");
    expect(initials("x_y_z")).toBe("XY");
    expect(initials("***")).toBe("*");
    expect(initials("")).toBe("?");
  });

  it("tells when another profile has the name, as the server would", () => {
    const dad = newProfile("dad", "Dad", [], 0);
    expect(nameTaken([dad], " dad ")).toBe(true);
    expect(nameTaken([dad], "Dad", "dad")).toBe(false);
    expect(nameTaken([dad], "Kiddo")).toBe(false);
  });

  it("takes passwords as Frag16 Server's admin settings do", () => {
    expect(passwordProblem("hunter2")).toBeUndefined();
    expect(passwordProblem("abc")).toBeDefined();
    expect(passwordProblem("x".repeat(33))).toBeDefined();
    expect(passwordProblem('say"quit')).toBeDefined();
    expect(passwordProblem("back\\slash")).toBeDefined();
    expect(passwordProblem("line\nbreak")).toBeDefined();
  });

  it("sends a kept password, or the one typed at Play for a profile that asks", () => {
    const dad = newProfile("dad", "Dad", [], 0);
    expect(joinPassword(dad, "typed")).toBeUndefined();
    expect(joinPassword({ ...dad, password: { kind: "saved", value: "hunter2" } })).toBe("hunter2");
    const asks = { ...dad, password: { kind: "ask" as const } };
    expect(joinPassword(asks)).toBeUndefined();
    expect(joinPassword(asks, "hunter2")).toBe("hunter2");
    expect(joinPassword(asks, 'bad"')).toBeUndefined();
  });

  it("keeps everything but the ID in its record, and reads it back", () => {
    const profile: PlayerProfile = {
      ...newProfile("dad", "Dad", [], 5),
      avatar: { kind: "art", art: "headshot", colour: "rust" },
      setup: { ...withSetting(defaultSetup("Dad"), "weather", false), fps: true },
      password: { kind: "saved", value: "hunter2" },
      used: 9,
    };
    const kept = JSON.parse(serializeProfile(profile));
    expect(kept).not.toHaveProperty("id");
    expect(kept.name).toBe("Dad");
    expect(kept.setup).not.toHaveProperty("name");
    expect(roundTrip(profile)).toEqual(profile);
  });

  it("falls back part by part on what it can't read", () => {
    const profile = parseProfile("dad", {
      v: 1,
      name: "Dad",
      avatar: { kind: "art", art: "gone", colour: "rust" },
      setup: { fps: true, profile: "ultra" },
      password: { kind: "saved", value: "no" },
      created: -1,
      used: "yesterday",
    });
    expect(profile).toEqual({
      id: "dad",
      avatar: { kind: "initials", colour: "sand" },
      setup: { ...defaultSetup("Dad"), fps: true },
      password: { kind: "none" },
      created: 0,
      used: 0,
    });
  });

  it("isn't fooled by what isn't a profile", () => {
    expect(parseProfile("dad", null)).toBeUndefined();
    expect(parseProfile("dad", { v: 2, name: "Dad" })).toBeUndefined();
    expect(parseProfile("dad", "Dad")).toBeUndefined();
    expect(parseProfile("bad.id", { v: 1, name: "Dad" })).toBeUndefined();
  });

  it("lists profiles as they were made", () => {
    const a = newProfile("a", "Alpha", [], 2);
    const b = newProfile("b", "Bravo", [], 1);
    const c = newProfile("c", "Charlie", [], 2);
    expect([c, a, b].sort(byCreated).map((p) => p.id)).toEqual(["b", "a", "c"]);
  });
});
