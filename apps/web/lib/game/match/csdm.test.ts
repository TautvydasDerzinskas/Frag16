import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { replacedByUs } from "./attach";
import { DEFAULT_RULES, SCREEN_IMAGES } from "./buy";
import {
  applyCsdmSlot,
  CHANGE_MS,
  type Csdm,
  CSDM_SLOTS,
  findGun,
  GUN_GROUPS,
  gunsCommand,
  initialCsdm,
  isCsdmSlot,
  loadoutKey,
  loadoutName,
  type LoadoutScreen,
  onSpawn,
  openLoadout,
  parseLoadout,
  pickGun,
  QUICK_MS,
  quickBarShows,
  secondsBack,
  serializeLoadout,
  teamKills,
} from "./csdm";
import { type KeyContext, routeKey } from "./keys";
import { apply, initialState } from "./state";
import { MatchStore } from "./store";

const plugins = join(import.meta.dirname, "../../../../server/native/plugins");
const guns = readFileSync(join(plugins, "csdm.inc"), "utf8");
const plugin = readFileSync(join(plugins, "frag16_csdm.sma"), "utf8");

/** A list of names in csdm.inc. */
const list = (name: string) =>
  [...(new RegExp(`${name}\\[\\]\\[\\] = \\{([^}]*)\\}`).exec(guns)?.[1] ?? "").matchAll(/"(\w+)"/g)].map((m) => m[1]);

const ids = (slot: "primary" | "pistol") =>
  GUN_GROUPS.filter((g) => g.slot === slot).flatMap((g) => g.guns.map((x) => x.id));

/** Slots one after another, as the plugin sends them. */
const send = (csdm: Csdm | null, slots: [number, number][], now = 0) =>
  slots.reduce<Csdm | null>((c, [index, value]) => applyCsdmSlot(c, index, value, now), csdm)!;

describe("CSDM's slots", () => {
  it("are numbered as the plugin numbers them, and kept from the game", () => {
    expect(plugin).toMatch(/SLOT_SPAWN = 54,[^\n]*\n\tSLOT_PROTECT,[^\n]*\n\tSLOT_RESPAWN\b/);
    expect(plugin).toContain(`#define SLOT_FREE_FOR_ALL ${CSDM_SLOTS.freeForAll}`);
    expect(CSDM_SLOTS).toEqual({ spawn: 54, protect: 55, respawn: 56, freeForAll: 137 });
    const store = new MatchStore();
    for (const index of Object.values(CSDM_SLOTS)) {
      expect(isCsdmSlot(index)).toBe(true);
      expect(replacedByUs(store, "StatusValue", Uint8Array.of(index, 1, 0))).toBe(true);
    }
    expect(isCsdmSlot(53) || isCsdmSlot(57)).toBe(false);
  });

  it("count each spawn, the protection after it and the wait to come back", () => {
    const alive = send(
      null,
      [
        [CSDM_SLOTS.respawn, 0],
        [CSDM_SLOTS.protect, 1],
        [CSDM_SLOTS.spawn, 1],
      ],
      1000,
    );
    expect(alive).toEqual({ freeForAll: false, spawns: 1, spawnAt: 1000, protected: true, backAt: null });
    expect(send(alive, [[CSDM_SLOTS.protect, 0]], 3000).protected).toBe(false);
    const dead = send(alive, [[CSDM_SLOTS.respawn, 1]], 5000);
    expect(dead.backAt).toBe(6000);
    // The same spawn again changes nothing.
    expect(send(alive, [[CSDM_SLOTS.spawn, 1]], 9000)).toBe(alive);
    const back = send(dead, [[CSDM_SLOTS.spawn, 2]], 6100);
    expect(back).toMatchObject({ spawns: 2, spawnAt: 6100, backAt: null });
  });

  it("can tell spectators the mode before their first spawn and keeps it across spawns", () => {
    const spectator = send(null, [[CSDM_SLOTS.freeForAll, 1]]);
    expect(spectator).toEqual({ ...initialCsdm(), freeForAll: true });
    expect(send(spectator, [[CSDM_SLOTS.freeForAll, 1]])).toBe(spectator);
    const playing = send(spectator, [[CSDM_SLOTS.spawn, 1]]);
    expect(playing.freeForAll).toBe(true);
    expect(send(playing, [[CSDM_SLOTS.freeForAll, 0]]).freeForAll).toBe(false);
  });

  it("come into the match state", () => {
    const state = apply(initialState(), { name: "StatusValue", data: { index: CSDM_SLOTS.spawn, value: 1 } }, 40);
    expect(state.csdm).toEqual({ ...initialCsdm(), spawns: 1, spawnAt: 40 });
    expect(apply(state, { name: "StatusValue", data: { index: CSDM_SLOTS.spawn, value: 1 } }, 50)).toBe(state);
  });

  it("count down whole seconds to coming back", () => {
    const dead: Csdm = { ...initialCsdm(), backAt: 3000 };
    expect(secondsBack(dead, 0)).toBe(3);
    expect(secondsBack(dead, 1001)).toBe(2);
    expect(secondsBack(dead, 2999)).toBe(1);
    expect(secondsBack(dead, 3500)).toBe(1);
    expect(secondsBack(initialCsdm(), 0)).toBeNull();
    expect(secondsBack(null, 0)).toBeNull();
  });
});

describe("CSDM's strip", () => {
  it("counts each team's kills from the scoreboard", () => {
    expect(
      teamKills({
        1: { team: "T", frags: 5 },
        2: { team: "T", frags: -1 },
        3: { team: "CT", frags: 7 },
        4: { team: "SPECTATOR", frags: 9 },
      }),
    ).toEqual({ T: 4, CT: 7 });
  });
});

describe("CSDM's guns", () => {
  it("are the plugin's, each once, with a picture the content manifest has", () => {
    expect(ids("primary").toSorted()).toEqual(list("DM_PRIMARY").toSorted());
    expect(ids("pistol").toSorted()).toEqual(list("DM_PISTOL").toSorted());
    const all = [...ids("primary"), ...ids("pistol")];
    expect(new Set(all).size).toBe(all.length);
    const pictures = GUN_GROUPS.flatMap((g) => g.guns.map((x) => x.image));
    expect(pictures.filter((image) => !SCREEN_IMAGES.includes(image))).toEqual([]);
    expect(GUN_GROUPS.map((g) => g.key)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("represents each category with one of its guns and gives every choice its own picture", () => {
    for (const { icon, guns } of GUN_GROUPS) expect(guns.some((gun) => gun.id === icon)).toBe(true);
    const images = GUN_GROUPS.flatMap((group) => group.guns.map((gun) => gun.image));
    expect(new Set(images).size).toBe(images.length);
  });

  it("go to the plugin as a command, with - for none", () => {
    expect(gunsCommand({ primary: "ak47", pistol: "deagle" })).toBe("csdm_guns ak47 deagle");
    expect(gunsCommand({ primary: null, pistol: "usp" })).toBe("csdm_guns - usp");
    expect(gunsCommand({ primary: "awp", pistol: null })).toBe("csdm_guns awp -");
  });

  it("are kept as the command takes them, and only guns the plugin offers are read back", () => {
    const loadout = { primary: "m4a1", pistol: null };
    expect(parseLoadout(serializeLoadout(loadout))).toEqual(loadout);
    expect(parseLoadout(" ak47  elite ")).toEqual({ primary: "ak47", pistol: "elite" });
    for (const bad of [null, undefined, "", "ak47", "ak47 deagle usp", "- -", "rpg deagle", "deagle ak47"])
      expect(parseLoadout(bad), String(bad)).toBeNull();
  });

  it("are named in words", () => {
    expect(loadoutName({ primary: "ak47", pistol: "deagle" })).toBe("AK-47 + Desert Eagle");
    expect(loadoutName({ primary: "awp", pistol: null })).toBe("AWP + your team's pistol");
    expect(loadoutName({ primary: null, pistol: "usp" })).toBe("USP");
    expect(loadoutName({ primary: null, pistol: null })).toBe("Your team's pistol");
    expect(findGun("deagle", "primary")).toBeUndefined();
  });
});

describe("CSDM's spawns", () => {
  it("tell the plugin the kept guns once, and open the loadout screen when none are kept", () => {
    const kept = { primary: "ak47", pistol: "deagle" };
    expect(onSpawn(false, kept)).toEqual({ command: "csdm_guns ak47 deagle", quick: true });
    expect(onSpawn(true, kept)).toEqual({ quick: true });
    expect(onSpawn(false, null)).toEqual({ open: true });
    expect(onSpawn(false, { primary: null, pistol: "usp" })).toEqual({ open: true });
    expect(onSpawn(false, { primary: "m4a1", pistol: null })).toEqual({ command: "csdm_guns m4a1 -", quick: true });
    expect(onSpawn(true, null)).toEqual({ quick: true });
  });

  it("show the quick bar for a moment after each spawn, not while dead", () => {
    const alive: Csdm = { ...initialCsdm(), spawns: 1, spawnAt: 1000 };
    expect(quickBarShows(alive, 1000)).toBe(true);
    expect(quickBarShows(alive, 1000 + QUICK_MS - 1)).toBe(true);
    expect(quickBarShows(alive, 1000 + QUICK_MS)).toBe(false);
    expect(quickBarShows({ ...alive, backAt: 5000 }, 1500)).toBe(false);
    expect(quickBarShows(initialCsdm(), 0)).toBe(false);
    expect(quickBarShows(null, 0)).toBe(false);
  });
});

describe("CSDM's loadout screen", () => {
  const fresh = openLoadout(null);
  const rifles = (screen: LoadoutScreen) => loadoutKey(screen, "Digit4", 4).screen!;

  it("always starts with categories and keeps a saved pistol in the draft", () => {
    expect(fresh).toEqual({ group: null, draft: { primary: null, pistol: null } });
    expect(openLoadout({ primary: "ak47", pistol: null })).toEqual({
      group: null,
      draft: { primary: "ak47", pistol: null },
    });
    const saved = { primary: null, pistol: "usp" };
    const screen = openLoadout(saved);
    expect(screen).toEqual({ group: null, draft: saved });
    expect(loadoutKey(screen, "Enter", null)).toEqual({ screen });
    const withRifle = pickGun(screen, 4, 3).screen!;
    expect(loadoutKey(withRifle, "Enter", null).take).toEqual({ primary: "ak47", pistol: "usp" });
    expect(saved.primary).toBeNull();
  });

  it("picks a category, then a primary, then a pistol, which takes the guns", () => {
    const inRifles = rifles(fresh);
    expect(loadoutKey(inRifles, "Backspace", null).screen).toEqual(fresh);
    expect(inRifles.group).toBe(4);
    const primary = loadoutKey(inRifles, "Digit3", 3);
    expect(primary).toEqual({ screen: { group: 1, draft: { primary: "ak47", pistol: null } } });
    expect(loadoutKey(primary.screen!, "Digit4", 4)).toEqual({
      screen: null,
      take: { primary: "ak47", pistol: "deagle" },
    });
  });

  it("ignores a category or a gun that isn't there", () => {
    const categories = { ...fresh, group: null };
    expect(loadoutKey(categories, "Digit9", 9)).toEqual({ screen: categories });
    expect(pickGun(fresh, 6, 2)).toEqual({ screen: fresh });
    expect(pickGun(fresh, 7, 1)).toEqual({ screen: fresh });
    expect(loadoutKey(fresh, "KeyQ", null)).toEqual({ screen: fresh });
  });

  it("takes the guns as they are on Enter, but not none at all, and closes on Esc or B", () => {
    expect(loadoutKey(fresh, "Enter", null)).toEqual({ screen: fresh });
    const kept = openLoadout({ primary: "awp", pistol: "usp" });
    expect(loadoutKey(kept, "NumpadEnter", null)).toEqual({ screen: null, take: { primary: "awp", pistol: "usp" } });
    expect(loadoutKey(kept, "Escape", null)).toEqual({ screen: null });
    expect(loadoutKey(kept, "KeyB", null)).toEqual({ screen: null });
  });
});

describe("CSDM's keys", () => {
  const ctx = (csdm: KeyContext["csdm"]): KeyContext => ({
    menu: null,
    buy: { open: false, first: null },
    team: "T",
    rules: DEFAULT_RULES,
    buyZone: true,
    preview: 0,
    grenade: null,
    voteKick: false,
    admin: null,
    csdm,
  });
  const kept = { primary: "m4a1", pistol: "usp" };

  it("open the loadout screen on B in place of the buy screen, putting the quick bar away", () => {
    expect(routeKey("KeyB", true, ctx({ screen: null, quick: true, kept }))).toEqual({
      take: true,
      loadout: openLoadout(kept),
      quick: false,
    });
  });

  it("go to the open screen, and taking guns sends and keeps them", () => {
    const screen = openLoadout(null);
    const key = (screen: LoadoutScreen, code: string) =>
      routeKey(code, true, ctx({ screen, quick: false, kept: null }));
    const pistols = key(screen, "Digit1").loadout!;
    const sidearm = key(pistols, "Digit2");
    expect(sidearm).toEqual({ take: true, loadout: { group: null, draft: { primary: null, pistol: "usp" } } });
    const rifles = key(sidearm.loadout!, "Digit4").loadout!;
    const primary = key(rifles, "Digit3").loadout!;
    expect(key(primary, "Digit2")).toEqual({
      take: true,
      loadout: null,
      guns: { primary: "ak47", pistol: "usp" },
      commands: ["csdm_guns ak47 usp"],
    });
    expect(routeKey("Escape", true, ctx({ screen, quick: false, kept: null }))).toEqual({ take: true, loadout: null });
    // Digits stay with the screen as they come up; moving keeps working.
    expect(routeKey("Digit2", false, ctx({ screen, quick: false, kept: null })).take).toBe(true);
    expect(routeKey("KeyW", true, ctx({ screen, quick: false, kept: null }))).toEqual({ take: false });
  });

  it("put the quick bar away on Enter, and leave Enter to the game otherwise", () => {
    expect(routeKey("Enter", true, ctx({ screen: null, quick: true, kept }))).toEqual({ take: true, quick: false });
    expect(routeKey("Enter", true, ctx({ screen: null, quick: false, kept }))).toEqual({ take: false });
    expect(routeKey("Enter", true, ctx(null))).toEqual({ take: false });
  });
});

it("shows immediate equip for the server's change window", () => {
  expect(Number(/#define CHANGE_SECONDS ([\d.]+)/.exec(plugin)?.[1]) * 1000).toBe(CHANGE_MS);
});
