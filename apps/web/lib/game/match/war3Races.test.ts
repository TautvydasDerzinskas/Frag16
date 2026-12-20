import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type KeyContext, routeKey, routeMouse } from "./keys";
import { parseTextMenu } from "./menu";
import type { Menu } from "./state";
import { faceCrop, PORTRAIT_FILES, PORTRAITS, portraitSrc, slicePosition } from "./war3Art";
import { firstFocus, isHero, moveFocus, RACE_ACTIONS, RACE_SKILLS, war3RaceMenu, buyUnderRaceMenu } from "./war3Races";

// War3FT's race menu as menus.inl MENU_ChangeRace writes it, with XP saved: the header and its experience column,
// the four races, "Select Hero" and the five heroes, then Auto-select on 0. The player is an Orc changing to Shadow
// Hunter at the next round.
const SAVED =
  "\\ySelect Race:\\RExperience\n\n" +
  "\\w1. Undead Scourge\\y\\R1240\n" +
  "\\w2. Human Alliance\\y\\R860\n" +
  "\\d3. Orcish Horde\\d\\R2250\n" +
  "\\w4. Night Elves of Kalimdor\\y\\R0\n" +
  "\n\\ySelect Hero\n\n" +
  "\\w5. Blood Mage\\y\\R420\n" +
  "\\r6. Shadow Hunter\\r\\R0\n" +
  "\\w7. Warden\\y\\R3100\n" +
  "\\w8. Crypt Lord\\y\\R90\n" +
  "\\w9. Chameleon\\y\\R0\n" +
  "\n\\w0. Auto-select";

// Without saved XP, and with War3FT's default of eight races: Auto-select takes 9 and Cancel 0.
const UNSAVED =
  "\\ySelect Race:\n\n" +
  "\\w1. Undead Scourge\\y\\R \n\\w2. Human Alliance\\y\\R \n\\w3. Orcish Horde\\y\\R \n" +
  "\\w4. Night Elves of Kalimdor\\y\\R \n\n\\ySelect Hero\n\n" +
  "\\w5. Blood Mage\\y\\R \n\\w6. Shadow Hunter\\y\\R \n\\w7. Warden\\y\\R \n\\w8. Crypt Lord\\y\\R \n" +
  "\n\\w9. Auto-select\n\\w0. Cancel";

describe("War3FT's race menu", () => {
  it("reads each race, its key and saved XP, the player's race and the one they change to", () => {
    const menu = war3RaceMenu(SAVED)!;
    expect(menu.saved).toBe(true);
    expect(menu.races.map((r) => [r.key, r.race, r.xp])).toEqual([
      [1, 1, 1240],
      [2, 2, 860],
      [3, 3, 2250],
      [4, 4, 0],
      [5, 5, 420],
      [6, 6, 0],
      [7, 7, 3100],
      [8, 8, 90],
      [9, 9, 0],
    ]);
    expect(menu.races.filter((r) => r.current).map((r) => r.race)).toEqual([3]);
    expect(menu.races.filter((r) => r.next).map((r) => r.race)).toEqual([6]);
    expect(menu.auto).toBe(10);
    expect(menu.cancel).toBeNull();
  });

  it("reads the menu without saved XP, with eight races, Auto-select and Cancel", () => {
    const menu = war3RaceMenu(UNSAVED)!;
    expect(menu.saved).toBe(false);
    expect(menu.races).toHaveLength(8);
    expect(menu.races.every((r) => r.xp === null && !r.current && !r.next)).toBe(true);
    expect(menu.auto).toBe(9);
    expect(menu.cancel).toBe(10);
  });

  it("tells a race the server holds back (grey, with a yellow XP column) from the player's own", () => {
    const menu = war3RaceMenu(SAVED.replace("\\w2. Human Alliance\\y", "\\d2. Human Alliance\\y"))!;
    expect(menu.races[1]!.current).toBe(false);
  });

  it("leaves other menus, and War3FT's in another language, as plain menus", () => {
    expect(war3RaceMenu("\\yShopmenu 1\\R$  Cost\n\n\\w1. Ankh of Reincarnation\\y\\R1500")).toBeUndefined();
    expect(war3RaceMenu(SAVED.replace("Undead Scourge", "Untote Geissel"))).toBeUndefined();
  });

  it("opens the strip on the race the player changes to, else their race, else the first", () => {
    expect(firstFocus(war3RaceMenu(SAVED)!)).toBe(5);
    expect(firstFocus(war3RaceMenu(SAVED.replace("\\r6. Shadow Hunter\\r", "\\w6. Shadow Hunter\\y"))!)).toBe(2);
    expect(firstFocus(war3RaceMenu(UNSAVED)!)).toBe(0);
  });

  it("moves the strip with the arrows, wrapping at either end", () => {
    const menu = war3RaceMenu(UNSAVED)!;
    expect(moveFocus(menu, 0, -1)).toBe(7);
    expect(moveFocus(menu, 7, 1)).toBe(0);
    expect(moveFocus(menu, 3, 1)).toBe(4);
  });

  it("knows every race's skills and ultimate, and which are heroes", () => {
    for (let race = 1; race <= 9; race++) expect(RACE_SKILLS[race]!.ultimate).not.toBe("");
    expect(RACE_SKILLS[1]!.ultimate).toBe("Suicide Bomber");
    expect(isHero(4)).toBe(false);
    expect(isHero(5)).toBe(true);
  });
});

describe("War3FT's race portraits", () => {
  it("has one for every race, in the map pictures folder the pages serve", () => {
    const folder = join(import.meta.dirname, "../../../../site/public/maps");
    expect(PORTRAIT_FILES).toHaveLength(9);
    for (const file of PORTRAIT_FILES) expect(existsSync(join(folder, file)), file).toBe(true);
  });

  it("finds a race's picture under the page's pictures folder", () => {
    expect(portraitSrc(3, "maps")).toBe("maps/war3-race.orc.webp");
    expect(portraitSrc(3, "/dev/maps/")).toBe("/dev/maps/war3-race.orc.webp");
    expect(portraitSrc(0, "maps")).toBeUndefined();
    expect(portraitSrc(3, undefined)).toBeUndefined();
  });

  it("crops the face into the HUD's ring, and starts the strip's slice a little above it", () => {
    // The orc's face is 30% of the picture's width: the picture is 0.8 / 0.3 of the ring's width.
    expect(faceCrop(3)).toEqual({ width: "266.7%", shift: "-52% -21%" });
    expect(faceCrop(0)).toBeUndefined();
    expect(slicePosition(3)).toBe("52% 9%");
    expect(slicePosition(9)).toBe(`44% ${Math.round((PORTRAITS[9]!.face.y - 0.12) * 1000) / 10}%`);
  });
});

describe("War3FT's keys", () => {
  const ctx = (over: Partial<KeyContext> = {}): KeyContext => ({
    menu: null,
    buy: { open: false, first: null },
    team: "CT",
    rules: { shield: false },
    buyZone: true,
    preview: 0,
    grenade: null,
    voteKick: false,
    admin: null,
    csdm: null,
    war3: { race: 3, level: 4 },
    ...over,
  });
  const textMenu = (text: string): Menu => ({
    kind: "text",
    menu: parseTextMenu(text),
    text,
    keys: 0x3ff,
    closesAt: null,
  });

  it("opens War3FT's shops on - and =, only on War3FT servers", () => {
    expect(routeKey("Minus", true, ctx())).toEqual({ take: true, commands: ["shopmenu"] });
    expect(routeKey("Equal", true, ctx())).toEqual({ take: true, commands: ["shopmenu2"] });
    expect(routeKey("Minus", false, ctx())).toEqual({ take: true });
    expect(routeKey("Minus", true, ctx({ war3: null }))).toEqual({ take: false });
    expect(routeKey("Minus", false, ctx({ war3: undefined }))).toEqual({ take: false });
  });

  it("sends the race key's action on H: Serpent Ward for a Shadow Hunter, levitation for an Undead", () => {
    expect(routeKey("KeyH", true, ctx({ war3: { race: 6, level: 2 } }))).toEqual({
      take: true,
      commands: [RACE_ACTIONS[6]!.command],
    });
    expect(routeKey("KeyH", true, ctx({ war3: { race: 1, level: 2 } }))).toEqual({
      take: true,
      commands: ["levitation"],
    });
    // Other races have nothing on H: the game gets it.
    expect(routeKey("KeyH", true, ctx())).toEqual({ take: false });
    expect(routeKey("KeyH", true, ctx({ war3: null }))).toEqual({ take: false });
  });

  it("sends the ultimate on middle click, for every race, only on War3FT servers", () => {
    expect(routeMouse(1, ctx())).toEqual(["ultimate"]);
    expect(routeMouse(1, ctx({ war3: { race: 1, level: 6 } }))).toEqual(["ultimate"]);
    expect(routeMouse(0, ctx())).toBeNull();
    expect(routeMouse(1, ctx({ war3: null }))).toBeNull();
  });

  it("opens the shops as the buy screen's categories 9 and 0, and buys by War3FT's numbers", () => {
    const open = { open: true, first: null };
    expect(routeKey("Digit9", true, ctx({ buy: open }))).toEqual({
      take: true,
      commands: ["shopmenu"],
      buy: { open: true, first: 9 },
    });
    expect(routeKey("Digit0", true, ctx({ buy: open }))).toEqual({
      take: true,
      commands: ["shopmenu2"],
      buy: { open: true, first: 10 },
    });
    expect(routeKey("Digit3", true, ctx({ buy: { open: true, first: 9 } }))).toEqual({
      take: true,
      commands: ["menuselect 3"],
      buy: { open: false, first: null },
      closeMenu: true,
    });
    // 0 is War3FT's Exit: it buys nothing.
    expect(routeKey("Digit0", true, ctx({ buy: { open: true, first: 10 } }))).toEqual({ take: true });
    // - and = switch the buy screen to a shop.
    expect(routeKey("Equal", true, ctx({ buy: { open: true, first: 9 } }))).toEqual({
      take: true,
      commands: ["shopmenu2"],
      buy: { open: true, first: 10 },
    });
    // Without War3FT, 9 and 0 are no category.
    expect(routeKey("Digit9", true, ctx({ buy: open, war3: null }))).toEqual({ take: true });
  });

  it("closes War3FT's menu with its shop: Backspace, Esc and B", () => {
    const shop = { open: true, first: 9 };
    expect(routeKey("Backspace", true, ctx({ buy: shop }))).toEqual({
      take: true,
      buy: { open: true, first: null },
      closeMenu: true,
    });
    expect(routeKey("Escape", true, ctx({ buy: shop }))).toEqual({
      take: true,
      buy: { open: false, first: null },
      closeMenu: true,
    });
    // The game's own categories leave menus be.
    expect(routeKey("Escape", true, ctx({ buy: { open: true, first: 4 } }))).toEqual({
      take: true,
      buy: { open: false, first: null },
    });
  });

  it("moves the race picker's strip with the arrows, and Enter picks the race it has open", () => {
    const races = ctx({ menu: textMenu(SAVED), raceKey: 6 });
    expect(routeKey("ArrowLeft", true, races)).toEqual({ take: true, raceFocus: -1 });
    expect(routeKey("ArrowRight", true, races)).toEqual({ take: true, raceFocus: 1 });
    expect(routeKey("Enter", true, races)).toEqual({ take: true, commands: ["menuselect 6"], closeMenu: true });
    expect(routeKey("Digit2", true, races)).toEqual({ take: true, commands: ["menuselect 2"], closeMenu: true });
    // Another text menu: arrows and Enter go to the game.
    expect(routeKey("ArrowLeft", true, ctx({ menu: textMenu(SAVED) }))).toEqual({ take: false });
  });
});

describe("B in War3FT's race menu", () => {
  const ctx = (over: Partial<KeyContext> = {}): KeyContext => ({
    menu: null,
    buy: { open: false, first: null },
    team: "CT",
    rules: { shield: false },
    buyZone: true,
    preview: 0,
    grenade: null,
    voteKick: false,
    admin: null,
    csdm: null,
    war3: { race: 0, level: 0 },
    ...over,
  });
  const textMenu = (text: string): Menu => ({
    kind: "text",
    menu: parseTextMenu(text),
    text,
    keys: 0x3ff,
    closesAt: null,
  });

  it("does nothing, pressed or released, while the race menu is open", () => {
    const open = ctx({ menu: textMenu(SAVED), raceKey: 6 });
    expect(routeKey("KeyB", true, open)).toEqual({ take: true });
    expect(routeKey("KeyB", false, open)).toEqual({ take: true });
  });

  it("works as before with another text menu or none", () => {
    expect(routeKey("KeyB", true, ctx({ menu: textMenu(SAVED) }))).toEqual({ take: false });
    expect(routeKey("KeyB", true, ctx())).toEqual({ take: true, buy: { open: true, first: null } });
  });

  it("closes an open buy screen when a race menu comes", () => {
    const menu = war3RaceMenu(SAVED)!;
    expect(buyUnderRaceMenu({ open: true, first: 9 }, menu)).toEqual({ open: false, first: null });
    const closed = { open: false, first: null };
    expect(buyUnderRaceMenu(closed, menu)).toBe(closed);
    const open = { open: true, first: 2 };
    expect(buyUnderRaceMenu(open, undefined)).toBe(open);
  });
});
