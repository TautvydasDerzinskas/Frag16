import { describe, expect, it } from "vitest";
import { clockText } from "./clock";
import { buyMenu, DEFAULT_RULES, findItem, SCREEN_IMAGES } from "./buy";
import { screenImages } from "@frag16/protocol";
import { grenadeCommand, grenadesCarried } from "./grenades";
import { digitOf, type KeyContext, pauseEsc, routeKey } from "./keys";
import { gameMenu, keyAllowed, nativeMenu, parseTextMenu, radioMenu, withMenuWords } from "./menu";
import { KEY_BINDS } from "../engine/startup";
import { RADIO_TABS, radioCalls } from "./radio";
import { decode, MessageReader } from "./messages";
import { pingText, scoreRows } from "./scoreboard";
import { formatStatus } from "./statusBar";
import {
  chatListeners,
  HIDE,
  replacedByUs,
  STOCK_ELEMENTS,
  stockHudBits,
  takeCentreText,
  takeHudText,
  takeWar3Award,
} from "./attach";
import { CHAT_KEPT, PRINT } from "./chat";
import { lexicon } from "./lexicon";
import { MatchStore } from "./store";
import {
  countUp,
  isWar3RaceInfo,
  parseWar3,
  parseWar3Award,
  parseWar3Spec,
  parseWar3Xp,
  xpNote,
  xpScenes,
} from "./war3";
import {
  apply,
  BOMB_FUSE_WINDOW_MS,
  closeMenu,
  initialState,
  type MatchState,
  watchedWar3,
  withChat,
  withRadarCleared,
  withXpGain,
  XP_JOIN_MS,
} from "./state";
import { decodeTga } from "./tga";

/** Writes a message the way ReGameDLL does: bytes, little-endian shorts and longs, NUL-terminated strings. */
function msg(...parts: (["b", number] | ["s", number] | ["l", number] | ["str", string])[]): Uint8Array {
  const out: number[] = [];
  for (const [kind, v] of parts) {
    if (kind === "b") out.push(v & 0xff);
    else if (kind === "s") out.push(v & 0xff, (v >> 8) & 0xff);
    else if (kind === "l") out.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff);
    else out.push(...new TextEncoder().encode(v), 0);
  }
  return Uint8Array.from(out);
}
const read = (bytes: Uint8Array) => new MessageReader(bytes);

describe("HUD message decoding", () => {
  it("reads the formats the game DLL writes", () => {
    expect(decode.Money(read(msg(["l", 16000], ["b", 1])))).toEqual({ money: 16000 });
    expect(decode.CurWeapon(read(msg(["b", 1], ["b", 28], ["b", 30])))).toEqual({ active: true, weapon: 28, clip: 30 });
    expect(decode.CurWeapon(read(msg(["b", 1], ["b", 29], ["b", 255]))).clip).toBe(-1);
    expect(decode.ScoreInfo(read(msg(["b", 3], ["s", 12], ["s", -1], ["s", 0], ["s", 2])))).toEqual({
      player: 3,
      frags: 12,
      deaths: -1,
      teamId: 2,
    });
    expect(decode.TeamInfo(read(msg(["b", 3], ["str", "TERRORIST"])))).toEqual({ player: 3, team: "T" });
    expect(decode.TeamScore(read(msg(["str", "CT"], ["s", 7])))).toEqual({ team: "CT", score: 7 });
    expect(decode.StatusIcon(read(msg(["b", 2], ["str", "c4"], ["b", 0], ["b", 160], ["b", 0])))).toEqual({
      status: 2,
      icon: "c4",
    });
    expect(decode.ShowMenu(read(msg(["s", 0x3ff], ["b", 255], ["b", 0], ["str", "\\yMenu"])))).toEqual({
      keys: 0x3ff,
      time: -1,
      more: false,
      text: "\\yMenu",
    });
    // Coordinates in eighths of a unit.
    expect(decode.BombDrop(read(msg(["s", 80], ["s", -16], ["s", 8], ["b", 1])))).toEqual({
      x: 10,
      y: -2,
      z: 1,
      planted: true,
    });
    expect(decode.Radar(read(msg(["b", 7], ["s", -8000], ["s", 2004], ["s", 512])))).toEqual({
      player: 7,
      x: -1000,
      y: 250.5,
      z: 64,
    });
  });

  it("doesn't read past a short message", () => {
    expect(decode.ScoreInfo(read(msg(["b", 3])))).toEqual({ player: 3, frags: 0, deaths: 0, teamId: 0 });
  });
});

describe("text menus", () => {
  it("parses an AMX Mod X menu: title, items with section headings, disabled items, 0 as the tenth key", () => {
    const menu = parseTextMenu(
      "\\ySelect Race:\n\n\\r1.\\w Undead Scourge\n\\d2. Human Alliance\n\\ySelect Hero\n\\r5.\\w Blood Mage\n\n\\r0.\\w Cancel\n\\dPage 1/2",
    );
    expect(menu.title).toBe("Select Race:");
    expect(menu.items).toEqual([
      { key: 1, label: "Undead Scourge", disabled: false },
      { key: 2, label: "Human Alliance", disabled: true },
      { key: 5, label: "Blood Mage", disabled: false, section: "Select Hero" },
      { key: 10, label: "Cancel", disabled: false },
    ]);
    expect(menu.notes).toEqual(["Page 1/2"]);
  });

  it("recognises the game's own menus by their tokens", () => {
    expect(gameMenu("#Team_Select_Spect")).toBe("team");
    expect(gameMenu("#IG_Team_Select")).toBe("team");
    expect(gameMenu("#Terrorist_Select")).toBe("skin");
    expect(gameMenu("#Buy")).toBe("buy");
    expect(gameMenu("\\yWar3FT menu")).toBeUndefined();
    // The radio menus (Z, X, V) and other tokens without a screen of ours stay the game's.
    expect(nativeMenu("#RadioA")).toBe(true);
    expect(nativeMenu("#RadioC ")).toBe(true);
    expect(nativeMenu("#Team_Select")).toBe(false);
    expect(nativeMenu("#Buy")).toBe(false);
    expect(nativeMenu("\\yWar3FT menu\n1. Race")).toBe(false);
    expect(nativeMenu("#Title\n1. Item")).toBe(false);
    expect(keyAllowed(0b1000000000, 10)).toBe(true);
    expect(keyAllowed(0b1, 2)).toBe(false);
  });
});

describe("match state", () => {
  const step = (s: MatchState, name: string, bytes: Uint8Array, now = 0) =>
    apply(
      s,
      { name, data: (decode as Record<string, (r: MessageReader) => unknown>)[name]!(read(bytes)) } as never,
      now,
    );

  it("keeps parts that didn't change, so screens don't re-render", () => {
    const s0 = initialState();
    const s1 = step(s0, "Money", msg(["l", 800], ["b", 0]));
    expect(s1.hud.money).toBe(800);
    expect(s1.players).toBe(s0.players);
    expect(step(s1, "Money", msg(["l", 800], ["b", 0]))).toBe(s1);
  });

  it("shows the shared warmup clock through late joins and respawns, then the live freeze time", () => {
    const clock = (value: number) => msg(["b", 138], ["s", value]);
    expect(replacedByUs(new MatchStore(), "StatusValue", clock(134))).toBe(true);
    let s = step(initialState(), "StatusValue", clock(134));
    s = step(s, "RoundTime", msg(["s", 41]), 0);
    expect(clockText(s.hud, 0)).toBe("WARMUP 2:14");
    s = step(s, "StatusValue", clock(0));
    expect(clockText(s.hud, 0)).toBe("WARMUP 0:00");
    s = step(s, "StatusValue", clock(-1));
    s = step(s, "RoundTime", msg(["s", 3]), 1000);
    expect(clockText(s.hud, 1000)).toBe("0:03");
    expect(s.status.values).toEqual({});
  });

  it("tracks the bomb from carrier to bomb zone to planted, and clears it with the next round", () => {
    let s = step(initialState(), "StatusIcon", msg(["b", 1], ["str", "c4"]));
    expect(s.hud.bomb).toBe("carrying");
    s = step(s, "StatusIcon", msg(["b", 2], ["str", "c4"]));
    expect(s.hud.bomb).toBe("in-zone");
    s = step(s, "BombDrop", msg(["s", 0], ["s", 0], ["s", 0], ["b", 1]));
    s = step(s, "StatusIcon", msg(["b", 0], ["str", "c4"]));
    expect(s.hud.bomb).toBe("planted");
    s = step(s, "RoundTime", msg(["s", 115]), 50_000);
    expect(s.hud).toMatchObject({ bomb: "none", roundEndsAt: 165_000, plantedAt: null, bombEndsAt: null });
  });

  it("counts down the bomb's fuse when the server sends it just after the plant", () => {
    let s = step(initialState(), "RoundTime", msg(["s", 150]), 0);
    s = step(s, "BombDrop", msg(["s", 0], ["s", 0], ["s", 0], ["b", 1]), 60_000);
    expect(s.hud).toMatchObject({ bomb: "planted", plantedAt: 60_000, bombEndsAt: null });
    // Frag16 Server's rules plugin: a second later, the fuse less that second.
    s = step(s, "RoundTime", msg(["s", 44]), 61_000);
    expect(s.hud).toMatchObject({ bomb: "planted", bombEndsAt: 105_000, roundEndsAt: 150_000 });
    // The next round's clock, after the explosion and the round's end.
    s = step(s, "RoundTime", msg(["s", 150]), 111_000);
    expect(s.hud).toMatchObject({ bomb: "none", roundEndsAt: 261_000, plantedAt: null, bombEndsAt: null });
  });

  it("keeps the fuse when the server sends the clock again mid-round, and ends it when the bomb is defused or blows", () => {
    let s = step(initialState(), "RoundTime", msg(["s", 150]), 0);
    s = step(s, "BombDrop", msg(["s", 0], ["s", 0], ["s", 0], ["b", 1]), 60_000);
    s = step(s, "RoundTime", msg(["s", 44]), 61_000);
    // We respawn mid-round (War3FT): the server sends the round's clock, then the plant, again.
    s = step(s, "RoundTime", msg(["s", 70]), 70_000);
    s = step(s, "BombDrop", msg(["s", 0], ["s", 0], ["s", 0], ["b", 1]), 70_000);
    expect(s.hud).toMatchObject({ bomb: "planted", plantedAt: 60_000, bombEndsAt: 105_000, roundEndsAt: 140_000 });
    // A server with mp_show_bomb_timer sends the fuse itself as the clock: it stays the fuse.
    s = step(s, "RoundTime", msg(["s", 25]), 80_500);
    expect(s.hud).toMatchObject({ bomb: "planted", bombEndsAt: 105_500, roundEndsAt: 140_000 });
    // Defused: everyone hears BombPickup.
    s = step(s, "BombPickup", new Uint8Array(), 90_000);
    expect(s.hud).toMatchObject({ bomb: "none", plantedAt: null, bombEndsAt: null });
    // A terrorist picking up a dropped bomb is no planted bomb's end.
    const carried = step(initialState(), "StatusIcon", msg(["b", 1], ["str", "c4"]));
    expect(step(carried, "BombPickup", new Uint8Array()).hud.bomb).toBe("carrying");
  });

  it("keeps a planted bomb without a countdown on servers that send no fuse", () => {
    let s = step(initialState(), "BombDrop", msg(["s", 0], ["s", 0], ["s", 0], ["b", 1]), 60_000);
    s = step(s, "RoundTime", msg(["s", 150]), 60_000 + BOMB_FUSE_WINDOW_MS + 5_000);
    expect(s.hud).toMatchObject({ bomb: "none", bombEndsAt: null, roundEndsAt: 218_000 });
  });

  it("works out the reserve ammunition from the weapon list", () => {
    let s = step(
      initialState(),
      "WeaponList",
      msg(["str", "weapon_ak47"], ["b", 2], ["b", 90], ["b", 255], ["b", 255], ["b", 0], ["b", 1], ["b", 28], ["b", 0]),
    );
    s = step(s, "AmmoX", msg(["b", 2], ["b", 60]));
    s = step(s, "CurWeapon", msg(["b", 1], ["b", 28], ["b", 30]));
    expect(s.hud).toMatchObject({ weapon: 28, clip: 30, reserve: 60 });
    s = step(s, "AmmoX", msg(["b", 2], ["b", 30]));
    expect(s.hud.reserve).toBe(30);
  });

  it("joins multi-part menus and tells game menus from plugin menus", () => {
    let s = step(initialState(), "ShowMenu", msg(["s", 3], ["b", 0], ["b", 1], ["str", "\\yPick\n1. A"]));
    expect(s.menu).toBeNull();
    s = step(s, "ShowMenu", msg(["s", 3], ["b", 10], ["b", 0], ["str", "\n2. B"]), 500);
    // The joined text stays as sent, colour codes and all, for menus read more closely.
    expect(s.menu).toMatchObject({ kind: "text", keys: 3, closesAt: 10_500, text: "\\yPick\n1. A\n2. B" });
    expect(s.menu?.kind === "text" && s.menu.menu.items.map((i) => i.label)).toEqual(["A", "B"]);
    expect(step(s, "ShowMenu", msg(["s", 0], ["b", 0], ["b", 0], ["str", ""])).menu).toBeNull();
    expect(step(s, "VGUIMenu", msg(["b", 2], ["s", 51])).menu).toEqual({
      kind: "game",
      screen: "team",
      keys: 51,
      source: "vgui",
      menu: 2,
    });
    expect(closeMenu(closeMenu(s))).toEqual({ ...s, menu: null });
  });

  it("shows the radio menus on our card, with their words from the game files", () => {
    const words = lexicon(new Map([["radiob", '\\yGroup Radio Commands\\w\n\n1. "Go"\n2. "Fall Back"\n\n0. Exit']]));
    expect(radioMenu("#RadioB ")).toBe("B");
    expect(radioMenu("#Radio")).toBeUndefined();
    const sent = decode.ShowMenu(read(msg(["s", 0x203], ["b", 255], ["b", 0], ["str", "#RadioB"])));
    const store = new MatchStore();
    store.dispatch({ name: "ShowMenu", data: withMenuWords(sent, words) });
    expect(store.get().menu).toMatchObject({
      kind: "text",
      radio: "B",
      keys: 0x203,
      closesAt: null,
      menu: { title: "Group Radio Commands" },
    });
    // Ours shows it, so the game's own stays hidden.
    expect(replacedByUs(store, "ShowMenu", Uint8Array.of())).toBe(true);
    // Only the radio menus take words, and only when the files have them.
    const plugin = decode.ShowMenu(read(msg(["s", 3], ["b", 0], ["b", 0], ["str", "#Plugin_Menu"])));
    expect(withMenuWords(plugin, words)).toBe(plugin);
    const radioC = decode.ShowMenu(read(msg(["s", 3], ["b", 0], ["b", 0], ["str", "#RadioC"])));
    expect(withMenuWords(radioC, words)).toBe(radioC);
  });

  it("lists a radio menu's calls with their icons, and its Exit in the card's footer", () => {
    const menu = parseTextMenu(
      '\\yRadio Responses/Reports\\w\n\n1. "Affirmative/Roger"\n2. "Enemy Spotted"\n7. "She\'s gonna Blow!"\n\n0. Exit',
    );
    expect(radioCalls("C", menu, 0b1000000011)).toEqual([
      { key: 1, label: "Affirmative/Roger", icon: "yes", urgent: false, disabled: false },
      { key: 2, label: "Enemy Spotted", icon: "eye", urgent: true, disabled: false },
      { key: 7, label: "She's gonna Blow!", icon: "bomb", urgent: true, disabled: true },
    ]);
    // Every call of the three menus has an icon.
    for (const [radio, count] of [
      ["A", 6],
      ["B", 6],
      ["C", 9],
    ] as const) {
      const all = parseTextMenu(Array.from({ length: count }, (_, i) => `${i + 1}. "Call"`).join("\n"));
      expect(
        radioCalls(radio, all, 0x3ff).every((c) => c.icon !== undefined),
        radio,
      ).toBe(true);
    }
    expect(RADIO_TABS.map((t) => `${t.key}:${t.command}`)).toEqual(["Z:radio1", "X:radio2", "V:radio3"]);
    // Each tab's key opens its menu: Z and X by the game's own binds, V by the one every join sets.
    const bound = new Map<string, string>([
      ["z", "radio1"],
      ["x", "radio2"],
      ...KEY_BINDS.map((b) => [b.key, b.command] as [string, string]),
    ]);
    for (const tab of RADIO_TABS) expect(bound.get(tab.key.toLowerCase())).toBe(tab.command);
  });

  it("leaves the radio menus to the game when the files lack their words, closing a menu of ours they replace", () => {
    const radio = msg(["s", 0x3ff], ["b", 255], ["b", 0], ["str", "#RadioA"]);
    expect(step(initialState(), "ShowMenu", radio).menu).toBeNull();
    const plugin = step(initialState(), "ShowMenu", msg(["s", 3], ["b", 0], ["b", 0], ["str", "\\yPick\n1. A"]));
    expect(plugin.menu).not.toBeNull();
    expect(step(plugin, "ShowMenu", radio).menu).toBeNull();
    // With no menu of ours open, the game draws its own.
    const store = new MatchStore();
    store.dispatch({ name: "ShowMenu", data: decode.ShowMenu(read(radio)) });
    expect(replacedByUs(store, "ShowMenu", radio)).toBe(false);
  });
});

const ctx = (over: Partial<KeyContext> = {}): KeyContext => ({
  menu: null,
  buy: { open: false, first: null },
  team: "T",
  rules: DEFAULT_RULES,
  buyZone: true,
  preview: 0,
  grenade: null,
  voteKick: false,
  admin: null,
  csdm: null,
  ...over,
});

describe("in-game keys", () => {
  it("buys with B and two digits, numbered per team", () => {
    expect(routeKey("KeyB", true, ctx())).toMatchObject({ take: true, buy: { open: true, first: null } });
    expect(routeKey("Digit4", true, ctx({ buy: { open: true, first: null } }))).toMatchObject({
      take: true,
      buy: { open: true, first: 4 },
    });
    expect(routeKey("Digit3", true, ctx({ buy: { open: true, first: 4 } }))).toMatchObject({
      commands: ["ak47"],
      buy: { open: false, first: null },
    });
    expect(routeKey("Digit3", true, ctx({ team: "CT", buy: { open: true, first: 4 } })).commands).toEqual(["m4a1"]);
    expect(routeKey("Digit6", true, ctx({ buy: { open: true, first: null } })).commands).toEqual(["primammo"]);
    expect(routeKey("KeyB", true, ctx({ buyZone: false })).commands).toEqual(["buy"]);
  });

  it("moves through the buy screen's categories and buys ammo as the game's keys do", () => {
    const open = { open: true, first: null };
    const rifles = { open: true, first: 4 };
    // , and . buy a magazine each and leave the screen as it was; 6 and 7 fill up and close it.
    expect(routeKey("Comma", true, ctx({ buy: rifles }))).toEqual({ take: true, commands: ["buyammo1"] });
    expect(routeKey("Period", true, ctx({ buy: open }))).toEqual({ take: true, commands: ["buyammo2"] });
    expect(routeKey("Digit7", true, ctx({ buy: open }))).toMatchObject({ commands: ["secammo"], buy: { open: false } });
    // Backspace goes back to the categories; keys without a category or an item do nothing.
    expect(routeKey("Backspace", true, ctx({ buy: rifles }))).toEqual({ take: true, buy: open });
    expect(routeKey("Backspace", true, ctx({ buy: open }))).toEqual({ take: true });
    expect(routeKey("Digit9", true, ctx({ buy: open }))).toEqual({ take: true });
    expect(routeKey("Digit7", true, ctx({ buy: rifles }))).toEqual({ take: true });
    // Outside the buy screen the game's own key bindings handle , and .
    expect(routeKey("Comma", true, ctx())).toEqual({ take: false });
  });

  it("offers the shield only to CTs on servers that allow it", () => {
    const equipment = { open: true, first: 8 };
    expect(routeKey("Digit8", true, ctx({ team: "CT", buy: equipment }))).toEqual({ take: true });
    expect(routeKey("Digit8", true, ctx({ team: "CT", buy: equipment, rules: { shield: true } })).commands).toEqual([
      "shield",
    ]);
    expect(routeKey("Digit8", true, ctx({ team: "T", buy: equipment, rules: { shield: true } }))).toEqual({
      take: true,
    });
  });

  it("picks in menus with the command each menu expects", () => {
    const team = { kind: "game", screen: "team", keys: 51, source: "vgui", menu: 2 } as const;
    expect(routeKey("Digit5", true, ctx({ menu: team }))).toMatchObject({ commands: ["jointeam 5"], closeMenu: true });
    expect(routeKey("Digit3", true, ctx({ menu: team }))).toEqual({ take: true });
    expect(routeKey("Digit5", true, ctx({ menu: { ...team, screen: "skin", keys: 31, menu: 26 } })).commands).toEqual([
      "joinclass 5",
    ]);
    const skin = { ...team, screen: "skin", keys: 31, menu: 26 } as const;
    expect(routeKey("ArrowDown", true, ctx({ menu: skin }))).toEqual({ take: true, preview: 1 });
    expect(routeKey("ArrowUp", true, ctx({ menu: skin }))).toEqual({ take: true, preview: -1 });
    expect(routeKey("Enter", true, ctx({ menu: skin, preview: 2 }))).toEqual({
      take: true,
      commands: ["joinclass 3"],
      closeMenu: true,
    });
    // A plugin's text-menu skin step takes menuselect, Enter included.
    expect(routeKey("Enter", true, ctx({ menu: { ...skin, source: "text" }, preview: 0 })).commands).toEqual([
      "menuselect 1",
    ]);
    expect(routeKey("Enter", true, ctx({ menu: team }))).toEqual({ take: false });
    expect(routeKey("ArrowDown", true, ctx({ menu: team }))).toEqual({ take: false });
    const text = { kind: "text", menu: parseTextMenu("1. A"), text: "1. A", keys: 0x3ff, closesAt: null } as const;
    expect(routeKey("Digit0", true, ctx({ menu: text })).commands).toEqual(["menuselect 10"]);
    expect(routeKey("Escape", true, ctx({ menu: text }))).toEqual({ take: true, closeMenu: true });
  });

  it("opens our chat box with Y and U, never the game's, and Esc pauses when nothing of ours is open", () => {
    expect(routeKey("KeyY", true, ctx())).toEqual({ take: true, chat: "all" });
    expect(routeKey("KeyU", true, ctx())).toEqual({ take: true, chat: "team" });
    // The game sees neither the press nor the release.
    expect(routeKey("KeyY", false, ctx())).toEqual({ take: true });
    // Over the buy screen and menus too, which stay open under it.
    expect(routeKey("KeyY", true, ctx({ buy: { open: true, first: null } }))).toEqual({ take: true, chat: "all" });
    const text = { kind: "text", menu: parseTextMenu("1. A"), text: "1. A", keys: 0x3ff, closesAt: null } as const;
    expect(routeKey("KeyU", true, ctx({ menu: text }))).toEqual({ take: true, chat: "team" });
    expect(routeKey("Escape", true, ctx())).toEqual({ take: true, pause: true });
    expect(routeKey("Tab", false, ctx())).toEqual({ take: true, scoreboard: false });
    expect(routeKey("KeyW", true, ctx())).toEqual({ take: false });
    expect(digitOf("Numpad0")).toBe(10);
  });

  it("opens or closes the Esc menu once for each Esc press, however long it is held", () => {
    expect(pauseEsc("Escape", "keydown", false)).toBe("toggle");
    // Held down to leave full screen where the page keeps Esc: the bar stays as it opened, and the game hears nothing.
    expect(pauseEsc("Escape", "keydown", true)).toBe("hold");
    expect(pauseEsc("Escape", "keyup", false)).toBeNull();
    expect(pauseEsc("KeyW", "keydown", false)).toBeNull();
  });

  it("brings out a grenade with 4 at once, even with more than one kind carried", () => {
    expect(routeKey("Digit4", true, ctx({ grenade: "weapon_flashbang" }))).toEqual({
      take: true,
      commands: ["weapon_flashbang"],
    });
    // Without one, the game's own slot 4; in menus and the buy screen, 4 picks as before.
    expect(routeKey("Digit4", true, ctx())).toEqual({ take: false });
    expect(
      routeKey("Digit4", true, ctx({ grenade: "weapon_hegrenade", buy: { open: true, first: null } })),
    ).toMatchObject({ buy: { first: 4 } });
    const text = { kind: "text", menu: parseTextMenu("4. D"), text: "4. D", keys: 0x3ff, closesAt: null } as const;
    expect(routeKey("Digit4", true, ctx({ grenade: "weapon_hegrenade", menu: text })).commands).toEqual([
      "menuselect 4",
    ]);
  });
});

describe("quick grenade switch", () => {
  // The game's ammo types for the grenades (from WeaponList): HE 12, flashbang 11, smoke 13; and an AK's.
  const carrying = (weapon: number, counts: Record<number, number>) => {
    let s = initialState();
    for (const [weapon, ammo, name] of [
      [4, 12, "weapon_hegrenade"],
      [25, 11, "weapon_flashbang"],
      [9, 13, "weapon_smokegrenade"],
      [28, 2, "weapon_ak47"],
    ] as const) {
      s = apply(s, { name: "WeaponList", data: { name, ammo, slot: weapon === 28 ? 0 : 3, weapon } }, 0);
    }
    for (const [ammo, count] of Object.entries(counts))
      s = apply(s, { name: "AmmoX", data: { ammo: Number(ammo), count } }, 0);
    return apply(s, { name: "CurWeapon", data: { active: true, weapon, clip: weapon === 28 ? 30 : -1 } }, 0);
  };

  it("lists the grenades carried in the game's slot order", () => {
    expect(grenadesCarried(carrying(28, { 11: 2, 12: 1, 13: 1 }))).toEqual([4, 25, 9]);
    expect(grenadesCarried(carrying(28, { 11: 0, 12: 1, 13: 0, 2: 90 }))).toEqual([4]);
    expect(grenadesCarried(carrying(28, { 2: 90 }))).toEqual([]);
  });

  it("brings out the first grenade, then the next one carried at each press, round to the first", () => {
    const counts = { 11: 2, 12: 1, 13: 1 };
    expect(grenadeCommand(carrying(28, counts), true)).toBe("weapon_hegrenade");
    expect(grenadeCommand(carrying(4, counts), true)).toBe("weapon_flashbang");
    expect(grenadeCommand(carrying(25, counts), true)).toBe("weapon_smokegrenade");
    expect(grenadeCommand(carrying(9, counts), true)).toBe("weapon_hegrenade");
    // Grenades not carried are skipped.
    expect(grenadeCommand(carrying(4, { 11: 0, 12: 1, 13: 1 }), true)).toBe("weapon_smokegrenade");
    expect(grenadeCommand(carrying(9, { 12: 0, 13: 1 }), true)).toBe("weapon_smokegrenade");
  });

  it("leaves 4 to the game with no grenade, or when dead", () => {
    expect(grenadeCommand(carrying(28, { 2: 90 }), true)).toBeNull();
    expect(grenadeCommand(carrying(28, { 12: 1 }), false)).toBeNull();
  });
});

describe("buy catalog", () => {
  it("gives each team its own codes, and every picture is in the content manifest", () => {
    expect(findItem("T", "43")?.name).toBe("AK-47");
    expect(findItem("CT", "43")?.name).toBe("M4A1");
    expect(findItem("T", "15")?.name).toBe("Dual Elites");
    expect(
      buyMenu("CT")
        .find((g) => g.key === 8)
        ?.items.at(-1)?.name,
    ).toBe("Defuse kit");
    expect(findItem("CT", "88", { shield: true })).toMatchObject({ name: "Tactical shield", price: 2200 });
    expect(DEFAULT_RULES.shield).toBe(false);
    expect(
      buyMenu("T")
        .flatMap((g) => g.items)
        .some((i) => i.name === "Defuse kit"),
    ).toBe(false);
    expect(SCREEN_IMAGES.filter((path) => !screenImages.includes(path))).toEqual([]);
  });
});

describe("scoreboard rows", () => {
  it("sorts each team by score, then fewer deaths, and lists the rest as spectators", () => {
    const info = [1, 2, 3, 4].map((index) => ({
      index,
      name: `p${index}`,
      ping: 5,
      loss: 0,
      me: index === 2,
      spectator: false,
      model: "",
      bot: false,
    }));
    const base = { dead: false, bomb: false, vip: false };
    const rows = scoreRows(info, {
      1: { ...base, team: "T", frags: 3, deaths: 2 },
      2: { ...base, team: "T", frags: 3, deaths: 1 },
      3: { ...base, team: "CT", frags: 0, deaths: 0 },
    });
    expect(rows.T.map((r) => r.index)).toEqual([2, 1]);
    expect(rows.CT.map((r) => r.name)).toEqual(["p3"]);
    expect(rows.spectators.map((r) => r.index)).toEqual([4]);
  });

  it("marks admins by server slot including spectators, never a bot even with a simulated ping", () => {
    const info = [1, 2, 16, 17, 32].map((index) => ({
      index,
      name: "Admin",
      ping: 38,
      loss: 0,
      me: false,
      spectator: true,
      model: "",
      bot: index === 16,
    }));
    expect(scoreRows(info, {}, 0x80018001).spectators.map((r) => r.admin)).toEqual([true, false, false, true, true]);
    expect(scoreRows(info, {}).spectators.some((r) => r.admin)).toBe(false);
  });

  it("keeps a simulated ping and leaves a dash when a bot has none", () => {
    expect(pingText({ ping: 42, bot: false })).toBe("42");
    expect(pingText({ ping: 0, bot: false })).toBe("0");
    expect(pingText({ ping: 0, bot: true })).toBe("–");
    expect(pingText({ ping: 5, bot: true })).toBe("–");
    expect(pingText({ ping: 64, bot: true })).toBe("64");
  });
});

describe("TGA images", () => {
  const header = (type: number, w: number, h: number, depth: number, desc: number) =>
    Uint8Array.from([0, 0, type, 0, 0, 0, 0, 0, 0, 0, 0, 0, w, 0, h, 0, depth, desc]);

  it("decodes bottom-up 32-bit pixels (the game's buy pictures) into top-down RGBA", () => {
    // Two rows of one pixel, BGRA: the file's first row is the bottom of the image.
    const tga = Uint8Array.from([...header(2, 1, 2, 32, 8), 255, 0, 0, 255, 0, 0, 255, 128]);
    expect(Array.from(decodeTga(tga).data)).toEqual([255, 0, 0, 128, 0, 0, 255, 255]);
  });

  it("decodes run-length encoded 24-bit pixels", () => {
    const tga = Uint8Array.from([...header(10, 3, 1, 24, 0x20), 0x82, 1, 2, 3]);
    expect(Array.from(decodeTga(tga).data)).toEqual([3, 2, 1, 255, 3, 2, 1, 255, 3, 2, 1, 255]);
  });

  it("refuses colour-mapped images and truncated files", () => {
    expect(() => decodeTga(Uint8Array.from(header(1, 1, 1, 8, 0)))).toThrow(/Unsupported/);
    expect(() => decodeTga(Uint8Array.from([...header(2, 2, 2, 32, 0), 1, 2, 3]))).toThrow(/cut short/);
  });
});

describe("status line", () => {
  const names: Record<number, string> = { 5: "Ana" };
  const nameOf = (i: number) => names[i];

  it("shows a plugin's text as it is, such as War3FT's race and XP", () => {
    expect(formatStatus("Blood Mage  XP: 0/450 ", {}, nameOf)).toEqual([{ text: "Blood Mage  XP: 0/450 " }]);
  });

  it("fills in CS's target ID, and drops lines whose value is unset", () => {
    const friend = "1 %c1: %p2\n2  %h: %i3%%";
    expect(formatStatus(friend, { 1: 1, 2: 5, 3: 75 }, nameOf)).toEqual([
      { text: "Friend: " },
      { text: "Ana", player: 5 },
      { text: "  Health: 75%" },
    ]);
    expect(formatStatus("1 %c1: %p2", { 1: 2, 2: 7 }, nameOf)).toEqual([
      { text: "Enemy: " },
      { text: "******", player: 7 },
    ]);
    expect(formatStatus(friend, { 1: 0 }, nameOf)).toEqual([]);
    expect(formatStatus("", {}, nameOf)).toEqual([]);
  });

  it("keeps the text by line and the values, and the game doesn't draw it under our health", () => {
    const s = initialState();
    const text = apply(s, { name: "StatusText", data: { line: 0, text: "Blood Mage  XP: 0/450" } }, 0);
    expect(text.status.lines).toEqual({ 0: "Blood Mage  XP: 0/450" });
    expect(apply(text, { name: "StatusText", data: { line: 0, text: "Blood Mage  XP: 0/450" } }, 0)).toBe(text);
    expect(apply(s, { name: "StatusValue", data: { index: 2, value: 5 } }, 0).status.values).toEqual({ 2: 5 });
    expect(replacedByUs(new MatchStore(), "StatusText", Uint8Array.of(0, 0))).toBe(true);
  });
});

describe("War3FT panel", () => {
  // XP shows in the panel itself (design/hud-feed-notices.html, option C), beside the count.
  it("words the XP beside the count: the sum and why, XP lost, or a level gained", () => {
    expect(xpNote({ xp: 35, reasons: ["Kill", "Headshot"], levelUp: false }, 3)).toEqual({
      tone: "gain",
      parts: ["+35 XP", "Kill", "Headshot"],
    });
    expect(xpNote({ xp: -40, reasons: ["Team kill"], levelUp: false }, 3)).toEqual({
      tone: "lost",
      parts: ["\u221240 XP", "Team kill"],
    });
    expect(xpNote({ xp: 1200, reasons: ["From an admin"], levelUp: false }, 3).parts[0]).toBe("+1,200 XP");
    expect(xpNote({ xp: 35, reasons: ["Kill"], levelUp: true }, 4)).toEqual({
      tone: "level",
      parts: ["Level 4", "new skill point"],
    });
  });

  it("puts XP in the face's TV: the sum, then why, a level gained in its place", () => {
    expect(xpScenes({ xp: 35, reasons: ["Kill", "Headshot"], levelUp: false }, 3)).toEqual({
      tone: "gain",
      first: { big: "+35", small: "XP" },
      why: ["Kill", "Headshot"],
    });
    expect(xpScenes({ xp: -40, reasons: ["Team kill"], levelUp: false }, 3)).toMatchObject({
      tone: "lost",
      first: { big: "\u221240" },
    });
    expect(xpScenes({ xp: 1200, reasons: ["From an admin"], levelUp: false }, 3).first.big).toBe("+1,200");
    expect(xpScenes({ xp: 35, reasons: ["Kill"], levelUp: true }, 4)).toEqual({
      tone: "level",
      first: { big: "4", small: "Level up" },
      why: ["New skill", "point"],
    });
  });

  it("keeps the TV's reasons to what the ring holds", () => {
    const reasons = ["Kill", "Headshot", "Planter killed", "Round won"];
    expect(xpScenes({ xp: 90, reasons, levelUp: false }, 3).why).toEqual(["Kill", "Headshot", "+2 more"]);
    expect(xpScenes({ xp: 60, reasons: reasons.slice(0, 3), levelUp: false }, 3).why).toEqual(reasons.slice(0, 3));
  });

  it("runs the XP count up quickly at first, then settles on the new value", () => {
    expect(countUp(385, 420, 0)).toBe(385);
    expect(countUp(385, 420, 1)).toBe(420);
    expect(countUp(385, 420, 1.4)).toBe(420);
    expect(countUp(385, 420, -1)).toBe(385);
    // Past halfway at half the time.
    expect(countUp(385, 420, 0.5)).toBeGreaterThan(385 + 35 / 2);
    expect(countUp(385, 420, 0.5)).toBeLessThan(420);
  });

  it("reads race, level, XP and items from each of War3FT's status line formats", () => {
    expect(parseWar3("Night Elves of Kalimdor  XP: 0/150 ")).toEqual({
      race: 4,
      level: 0,
      xp: 0,
      next: 150,
      items: [],
    });
    expect(parseWar3("Blood Mage Level: 4   XP: 1240/1500 Boots and Necklace[3]")).toEqual({
      race: 5,
      level: 4,
      xp: 1240,
      next: 1500,
      items: [
        { key: "boots", short: "Boots", name: "Boots of Speed" },
        { key: "necklace", short: "Necklace", name: "Necklace of Immunity", charges: 3 },
      ],
    });
    expect(parseWar3("Undead Level: 10   XP: 5820 Ankh")).toMatchObject({
      race: 1,
      level: 10,
      xp: 5820,
      next: null,
      items: [{ key: "ankh" }],
    });
    expect(parseWar3("No Race Claw")).toMatchObject({ race: 0, items: [{ key: "claw" }] });
    // Anything else stays a plain status line.
    expect(parseWar3("1 %c1: %p2")).toBeNull();
    expect(parseWar3("Kostas Level: 3   XP: 10/20 ")).toBeNull();
    expect(parseWar3("Blood Mage Level: 4   XP: 1240/1500 Rubber Duck")).toBeNull();
  });

  it("keeps the race when CS's target ID takes the same line, and follows the ultimate icon", () => {
    let s = apply(
      initialState(),
      { name: "StatusText", data: { line: 0, text: "Blood Mage Level: 4   XP: 1240/1500 " } },
      0,
    );
    expect(s.war3).toMatchObject({ race: 5, level: 4 });
    expect(s.status.lines).toEqual({});
    s = apply(s, { name: "StatusText", data: { line: 0, text: "1 %c1: %p2" } }, 0);
    expect(s.war3).toMatchObject({ race: 5 });
    expect(s.status.lines).toEqual({ 0: "1 %c1: %p2" });
    s = apply(s, { name: "StatusIcon", data: { status: 1, icon: "dmg_heat" } }, 0);
    expect(s.hud.ultimate).toBe(true);
    expect(apply(s, { name: "StatusIcon", data: { status: 0, icon: "dmg_heat" } }, 0).hud.ultimate).toBe(false);
  });

  it("reads War3FT's note on the player a dead player watches", () => {
    expect(
      parseWar3Spec("Undead Level: 3   XP: 420/600\nItem: Claw and Ring x2\nCurrent Health: 64\nArmor: 100"),
    ).toEqual({
      race: 1,
      level: 3,
      xp: 420,
      next: 600,
      items: [
        { key: "claw", short: "Claw", name: "Claws of Attack" },
        { key: "ring", short: "Ring", name: "Ring of Regeneration", charges: 2 },
      ],
    });
    expect(parseWar3Spec("Night Elf  XP: 40/150\nCurrent Health: 100\nArmor: 0")).toEqual({
      race: 4,
      level: 0,
      xp: 40,
      next: 150,
      items: [],
    });
    expect(parseWar3Spec("Warden Level: 10   XP: 6100\nItem: Boots\nCurrent Health: 12\nArmor: 0")).toMatchObject({
      race: 7,
      level: 10,
      next: null,
      items: [{ key: "boots" }],
    });
    expect(parseWar3Spec("No Race  XP: 0/150\nCurrent Health: 100\nArmor: 0")).toMatchObject({ race: 0, level: 0 });
    // Other plugins' HUD text, and War3FT's in another language, stay the game's to draw.
    expect(parseWar3Spec("Round 3 of 30")).toBeNull();
    expect(parseWar3Spec("Undead Level: 3   XP: 420/600\nTime left: 1:20")).toBeNull();
    expect(parseWar3Spec("Untoter Stufe: 3   EP: 420/600")).toBeNull();
    expect(parseWar3Spec("Undead Level: 3   XP: 420/600\nItem: Rubber Duck")).toBeNull();
  });

  it("keeps each watched player's War3FT note by player", () => {
    const note = parseWar3Spec("Orc Level: 2   XP: 200/300\nCurrent Health: 90\nArmor: 50")!;
    const s = watchedWar3(initialState(), 7, note);
    expect(s.spectator.war3).toEqual({ 7: note });
    expect(watchedWar3(s, 7, { ...note })).toBe(s);
    expect(watchedWar3(s, 0, note)).toBe(s);
  });

  it("keeps a death's zero health from the game, whose scoreboard would open over the screen", () => {
    const store = new MatchStore();
    expect(replacedByUs(store, "Health", Uint8Array.of(0))).toBe(true);
    expect(replacedByUs(store, "Health", Uint8Array.of(1))).toBe(false);
    expect(replacedByUs(store, "Health", Uint8Array.of(100))).toBe(false);
  });

  it("stops the game drawing the ultimate icon once the panel shows it", () => {
    const icon = (name: string) => Uint8Array.of(1, ...new TextEncoder().encode(name), 0, 255, 0, 0);
    const store = new MatchStore();
    expect(replacedByUs(store, "StatusIcon", icon("dmg_heat"))).toBe(false);
    store.dispatch({ name: "StatusText", data: { line: 0, text: "Blood Mage Level: 7   XP: 2950/3600 " } });
    expect(replacedByUs(store, "StatusIcon", icon("dmg_heat"))).toBe(true);
    expect(replacedByUs(store, "StatusIcon", icon("rescue"))).toBe(false);
  });
});

describe("plugin HUD text", () => {
  const war3 = "Orc Level: 2   XP: 200/300\nCurrent Health: 90\nArmor: 50";

  it("shows Ultimate Sounds' announcements in our HUD, and the game then draws none", () => {
    const store = new MatchStore();
    expect(takeHudText(store, "Moss: Rampage!", 0, 4000)).toBe(false);
    expect(store.get().announcement).toEqual({ id: 1, at: 4000, shout: { kind: "streak", tier: 7, who: "Moss" } });
    // The next takes its place, as the plugin's own does.
    expect(takeHudText(store, "::HEADSHOT::\nYou Owned Ghost !!", 0, 5000)).toBe(false);
    expect(store.get().announcement).toMatchObject({ id: 2, at: 5000, shout: { kind: "headshot", victim: "Ghost" } });
  });

  it("keeps War3FT's note on the player watched from the game, and leaves other text to the game", () => {
    const store = new MatchStore();
    // Just after a death, with no one watched yet: not drawn, and not kept for anyone.
    expect(takeHudText(store, war3, 0)).toBe(false);
    expect(store.get().spectator.war3).toEqual({});
    expect(takeHudText(store, war3, 7)).toBe(false);
    expect(store.get().spectator.war3[7]).toMatchObject({ level: 2, xp: 200 });
    expect(takeHudText(store, "Round 3 of 30", 7)).toBe(true);
    expect(store.get().announcement).toBeNull();
  });

  it("shows StatsX's round-end block in our HUD instead of the game's", () => {
    const store = new MatchStore();
    const block =
      "Best score: Ghost\n3 kill(s) / 2 hs -- 71.43% eff. / 45.00% acc.\n\n\n\n\nTERRORIST 4 / 58.33% eff. / 31.25% acc.\nCT 2 / 41.67% eff. / 27.12% acc.\n";
    expect(takeHudText(store, block, 0, 9000)).toBe(false);
    expect(store.get().roundEnd).toMatchObject({
      at: 9000,
      stats: { best: { name: "Ghost", kills: 3 }, teams: { CT: { score: 2 } } },
    });
  });

  it("shows a round's result and the bomb being planted in our HUD instead of the game's centre", () => {
    const store = new MatchStore();
    expect(takeCentreText(store, { dest: PRINT.center, text: "#Target_Bombed", args: [] }, 5000)).toBe(false);
    expect(store.get().roundEnd).toMatchObject({ at: 5000, result: { winner: "T", reason: "Target bombed" } });
    expect(takeCentreText(store, { dest: PRINT.center, text: "#Bomb_Planted", args: [] }, 6000)).toBe(false);
    expect(store.get().announcement).toMatchObject({ at: 6000, shout: { kind: "bomb" } });
    // The game keeps its other centre messages, and a round's result sent anywhere else.
    expect(takeCentreText(store, { dest: PRINT.center, text: "#Cannot_Be_Spectator", args: [] })).toBe(true);
    expect(takeCentreText(store, { dest: PRINT.notify, text: "#Terrorists_Win", args: [] })).toBe(true);
  });

  it("shows the game's centre notices in our words beside what they're about, and leaves plugins' centre text alone", () => {
    const store = new MatchStore();
    expect(takeCentreText(store, { dest: PRINT.center, text: "#Not_Enough_Money", args: [] }, 7000)).toBe(false);
    expect(store.get().notice).toMatchObject({
      id: 1,
      at: 7000,
      notice: { spot: "above", text: "Not enough money", broke: true },
    });
    expect(takeCentreText(store, { dest: PRINT.center, text: "#Cant_buy", args: ["45"] }, 8000)).toBe(false);
    expect(store.get().notice).toMatchObject({ id: 2, notice: { text: "Buy time is over" } });
    expect(store.get().hud.buyClosed).toBe(true);
    expect(takeCentreText(store, { dest: PRINT.center, text: "Round starts in 10", args: [] })).toBe(true);
    expect(takeCentreText(store, { dest: PRINT.talk, text: "#Not_Enough_Money", args: [] })).toBe(true);
    expect(store.get().notice?.id).toBe(2);
  });

  it("keeps War3FT's line on a dead player's own XP from the game, and updates their panel with it", () => {
    const store = new MatchStore();
    store.dispatch({ name: "StatusText", data: { line: 0, text: "Orc Level: 2   XP: 200/300 " } });
    expect(takeHudText(store, "Level: 2   XP: 260/300", 0)).toBe(false);
    expect(store.get().war3).toMatchObject({ race: 3, level: 2, xp: 260, next: 300 });
    expect(takeHudText(store, "Level: 10   XP: 6100", 7)).toBe(false);
    expect(store.get().war3).toMatchObject({ race: 3, level: 10, xp: 6100, next: null });
    expect(parseWar3Xp("XP: 40/150")).toEqual({ level: 0, xp: 40, next: 150 });
    expect(parseWar3Xp("XP: lots")).toBeNull();
    // Without a race from the status line there's nothing to update, but it still isn't drawn.
    const fresh = new MatchStore();
    expect(takeHudText(fresh, "XP: 40/150", 0)).toBe(false);
    expect(fresh.get().war3).toBeNull();
  });

  it("reads War3FT's chat lines about XP gained and lost", () => {
    expect(parseWar3Award("* [WAR3FT] You have been awarded 25 XP for killing the enemy\n")).toEqual({
      xp: 25,
      reason: "Kill",
    });
    expect(parseWar3Award("* [WC3] You have been awarded 10 XP for getting a headshot")).toEqual({
      xp: 10,
      reason: "Headshot",
    });
    expect(parseWar3Award("* [WAR3FT] You have been awarded 7 XP for a kill assist!")).toEqual({
      xp: 7,
      reason: "Assist",
    });
    expect(parseWar3Award("* [WAR3FT] You have lost 40 XP for killing a teammate")).toEqual({
      xp: -40,
      reason: "Team kill",
    });
    expect(parseWar3Award("* [WAR3FT] You have gained 30 XP for escaping as the VIP")).toEqual({
      xp: 30,
      reason: "VIP escaped",
    });
    // War3FT's own spelling.
    expect(parseWar3Award("* [WAR3FT] You recieved 50 XP for winning the round")).toEqual({
      xp: 50,
      reason: "Round won",
    });
    expect(parseWar3Award("* [WAR3FT] You just gained 100 experience from purchasing a tome")).toEqual({
      xp: 100,
      reason: "Tome",
    });
    expect(parseWar3Award("* [WAR3FT] The admin just awarded you 500 experience.")).toEqual({
      xp: 500,
      reason: "From an admin",
    });
    // A reason we have no words for reads as War3FT wrote it.
    expect(parseWar3Award("* [WAR3FT] You have been awarded 5 XP for something new")).toEqual({
      xp: 5,
      reason: "Something new",
    });
    // Its other lines, and anyone else's, stay chat.
    expect(parseWar3Award("* [WAR3FT] XP is saved automatically, you do not need to type this command")).toBeNull();
    expect(parseWar3Award("You have been awarded 25 XP for killing the enemy")).toBeNull();
  });

  it("adds up XP that comes together, and starts afresh after a pause or a change of sign", () => {
    const kill = { xp: 25, reason: "Kill" };
    let s = withXpGain(initialState(), kill, 1000);
    s = withXpGain(s, { xp: 10, reason: "Headshot" }, 1200);
    expect(s.xpGain).toMatchObject({ xp: 35, reasons: ["Kill", "Headshot"], levelUp: false, at: 1200 });
    // Each part shows afresh.
    const id = s.xpGain!.id;
    s = withXpGain(s, "level", 1300);
    expect(s.xpGain).toMatchObject({ xp: 35, levelUp: true });
    expect(s.xpGain!.id).toBeGreaterThan(id);
    // Two kills in a row read as one reason.
    s = withXpGain(s, kill, 1400);
    expect(s.xpGain).toMatchObject({ xp: 60, reasons: ["Kill", "Headshot"] });
    // Later, a new pop-up.
    s = withXpGain(s, kill, 1400 + XP_JOIN_MS);
    expect(s.xpGain).toMatchObject({ xp: 25, reasons: ["Kill"], levelUp: false });
    // A loss doesn't hide inside a gain.
    s = withXpGain(s, { xp: -40, reason: "Team kill" }, 1500 + XP_JOIN_MS);
    expect(s.xpGain).toMatchObject({ xp: -40, reasons: ["Team kill"] });
    // A level alone, then the XP that brought it.
    s = withXpGain(withXpGain(initialState(), "level", 0), kill, 100);
    expect(s.xpGain).toMatchObject({ xp: 25, reasons: ["Kill"], levelUp: true });
  });

  it("keeps a Phoenix revive until our panel returns and routes health and readiness without changing game stats", () => {
    const store = new MatchStore();
    const chat = (line: string) => ({ dest: PRINT.talk, text: "%s", args: [`* [WAR3FT] ${line}\n`] });
    const revive = chat("[LEGEND] S L 1 M has revived you");
    const bonus = chat("You will be given an additional 15 health");
    expect(takeWar3Award(store, revive)).toBe(true);
    expect(takeHudText(store, "Ultimate is ready.", 0)).toBe(true);
    store.dispatch({ name: "StatusText", data: { line: 0, text: "Human Level: 6   XP: 1840/2250 " } });
    store.dispatch({ name: "Health", data: { health: 0 } });
    expect(takeWar3Award(store, bonus)).toBe(true);
    expect(takeWar3Award(store, revive, 1000)).toBe(false);
    store.dispatch({ name: "Health", data: { health: 100 } });
    expect(store.get().war3Alert).toEqual({ at: 1000, alert: { kind: "revive", by: "[LEGEND] S L 1 M" } });
    expect(takeHudText(store, "You gained a Level", 0, 5000)).toBe(false);
    expect(takeWar3Award(store, bonus, 5050)).toBe(false);
    expect(store.get().war3Alert).toEqual({ at: 5050, alert: { kind: "health", hp: 15 } });
    expect(store.get().xpGain?.levelUp).toBe(true);
    expect(takeWar3Award(store, chat("You have been given 20 health points"), 6000)).toBe(false);
    expect(store.get().war3Alert?.alert).toEqual({ kind: "health", hp: 20 });
    expect(takeWar3Award(store, chat("You have been given 3 charges"))).toBe(true);
    expect(takeWar3Award(store, { ...bonus, args: ["Moss has revived you"] })).toBe(true);
    expect(takeHudText(store, "Ultimate not ready.\n(4 seconds remaining)", 0)).toBe(true);
    expect(takeHudText(store, "Ultimate is ready.\n", 0, 10000)).toBe(false);
    expect(store.get().war3Alert).toEqual({ at: 10000, alert: { kind: "ready" } });
    expect(store.get().hud).toMatchObject({ health: 100, ultimate: false });
  });

  it("shows War3FT's XP and level-up beside its panel while alive, and leaves them to the chat and the game while dead", () => {
    const store = new MatchStore();
    // As AMX Mod X sends a plugin's chat line in CS: the argument of "%s".
    const line = (text: string) => ({ dest: PRINT.talk, text: "%s", args: [`${text}\n`] });
    expect(takeWar3Award(store, line("* [WAR3FT] You have been awarded 25 XP for killing the enemy"), 5000)).toBe(
      false,
    );
    expect(takeHudText(store, "You gained a Level", 0, 5100)).toBe(false);
    expect(store.get().xpGain).toMatchObject({ xp: 25, reasons: ["Kill"], levelUp: true, at: 5100 });
    // Other chat, and the same words anywhere but the chat, aren't ours.
    expect(
      takeWar3Award(store, line("* [WAR3FT] XP is saved automatically, you do not need to type this command")),
    ).toBe(true);
    expect(
      takeWar3Award(store, {
        ...line("* [WAR3FT] You have been awarded 25 XP for killing the enemy"),
        dest: PRINT.center,
      }),
    ).toBe(true);
    // Sent as the text itself, as other mods do, it's the same line.
    expect(
      takeWar3Award(new MatchStore(), {
        dest: PRINT.talk,
        text: "* [WAR3FT] You recieved 30 XP for winning the round",
        args: [],
      }),
    ).toBe(false);
    // Dead, the panel shows the player watched: the line goes to the chat and the level-up stays the game's.
    store.dispatch({ name: "Health", data: { health: 0 } });
    expect(takeWar3Award(store, line("* [WAR3FT] You have been awarded 7 XP for a kill assist!"), 9000)).toBe(true);
    expect(takeHudText(store, "You gained a Level", 0, 9000)).toBe(true);
    expect(store.get().xpGain).toMatchObject({ at: 5100 });
  });

  it("keeps War3FT's race info out of the middle of the screen: the panel shows the race and level", () => {
    const store = new MatchStore();
    // At a spawn at level 0, and later with the skills (war3ft.inl WC3_ShowRaceInfo).
    expect(takeHudText(store, "Orcish Horde\nLevel 0", 0)).toBe(false);
    expect(
      takeHudText(
        store,
        "Human Alliance\nLevel 4\nInvisibility Level 1\nDevotion Aura Level 2\nBash Level 1\nUltimate: Teleport",
        0,
      ),
    ).toBe(false);
    expect(takeHudText(store, "You need to select a race first!", 0)).toBe(false);
    expect(isWar3RaceInfo("Night Elves of Kalimdor\nLevel 10\nEvasion Level 3\n")).toBe(true);
    // Other plugins' text that starts alike stays the game's.
    expect(takeHudText(store, "Orcish Horde\nLevel up soon!", 0)).toBe(true);
    expect(takeHudText(store, "Orcs\nLevel 3", 0)).toBe(true);
    expect(takeHudText(store, "Welcome!", 0)).toBe(true);
  });
});

describe("chat", () => {
  const strings = (byte: number, ...parts: string[]) =>
    Uint8Array.from([byte, ...parts.flatMap((p) => [...new TextEncoder().encode(p), 0])]);
  const context = {
    words: lexicon(new Map([["enemy_spotted", "Enemy spotted."]])),
    nameOf: (i: number) => ({ 7: "Moss", 8: "Koala" })[i],
    teamOf: () => "CT" as const,
  };

  it("moves only the plugin's round-start kill count from chat to the announcement band", () => {
    const store = new MatchStore();
    const hooks = chatListeners(store, context, () => 5000);
    const line = "You're on a streak of 14!";
    expect(hooks.TextMsg(strings(PRINT.talk, "%s", line + "\n"))).toBe(false);
    expect(store.get().announcement).toMatchObject({ at: 5000, shout: { kind: "roundStreak", kills: 14 } });
    expect(store.get().chat).toEqual([]);
    hooks.SayText(strings(7, "#Cstrike_Chat_All", "", line));
    hooks.TextMsg(strings(PRINT.talk, "3 deaths in a row. Time for a comeback!"));
    expect(store.get().chat).toHaveLength(2);
    expect(store.get().announcement?.id).toBe(1);
  });

  it("takes players' chat and radio calls from the game, which then draws no chat of its own", () => {
    const store = new MatchStore();
    const hooks = chatListeners(store, context, () => 5000);
    expect(hooks.SayText(strings(7, "#Cstrike_Chat_CT", "", "two long\n"))).toBe(false);
    expect(hooks.TextMsg(strings(PRINT.radio, "8", "#Game_radio", "Koala", "#Enemy_spotted"))).toBe(false);
    expect(store.get().chat).toMatchObject([
      { id: 1, at: 5000, name: "Moss", tags: ["team"], spans: [{ text: "two long" }] },
      { id: 2, at: 5000, name: "Koala", tags: ["radio"], spans: [{ text: "Enemy spotted." }] },
    ]);
  });

  it("leaves the game the centre of the screen, and takes its corner notices into the chat", () => {
    const store = new MatchStore();
    const hooks = chatListeners(store, context, () => 5000);
    expect(hooks.TextMsg(strings(PRINT.center, "#Cant_buy"))).toBe(true);
    // A notice without words stays the game's rather than show "#Game_join_ct".
    expect(hooks.TextMsg(strings(PRINT.notify, "#Game_join_ct", "Moss"))).toBe(true);
    expect(store.get().chat).toEqual([]);
    // With them, a player joining a team: the game draws nothing in its corner, and the chat says it.
    const words = lexicon(new Map([["game_join_ct", "%s is joining the Counter-Terrorist force"]]));
    const withWords = chatListeners(store, { ...context, words }, () => 5000);
    expect(withWords.TextMsg(strings(PRINT.notify, "#Game_join_ct", "Moss"))).toBe(false);
    expect(store.get().chat).toMatchObject([
      { id: 1, at: 5000, name: "", team: "CT", spans: [{ text: "Moss", tone: "team" }, { tone: "plain" }] },
    ]);
  });

  it("keeps the last few lines, numbered in order", () => {
    const draft = { sender: 0, name: "", team: null, tags: [], spans: [{ text: "hi", tone: "plain" as const }] };
    let s = initialState();
    for (let i = 0; i < CHAT_KEPT + 3; i++) s = withChat(s, draft, i);
    expect(s.chat).toHaveLength(CHAT_KEPT);
    expect(s.chat.map((l) => l.id)).toEqual(Array.from({ length: CHAT_KEPT }, (_, i) => i + 4));
  });
});

describe("the HideWeapon bits the in-game screens send", () => {
  it("are none when the game's HUD that ours replaces is switched off by its Draws, so its radar stays on", () => {
    expect(STOCK_ELEMENTS).toEqual(["health", "armour", "scenario", "timer", "money"]);
    // HIDE.health hides the radar too (cs16-client's CHudRadar::Draw).
    expect(stockHudBits(true)).toBe(0);
  });

  it("hide that HUD the old way, radar and all, when the Draws can't be switched off", () => {
    expect(stockHudBits(false)).toBe(HIDE.health);
  });
});

describe("the radar's marks", () => {
  const step = (s: MatchState, name: string, bytes: Uint8Array, now = 0) =>
    apply(
      s,
      { name, data: (decode as Record<string, (r: MessageReader) => unknown>)[name]!(read(bytes)) } as never,
      now,
    );
  const radar = (player: number, x: number, y: number, z = 0) =>
    msg(["b", player], ["s", x * 8], ["s", y * 8], ["s", z * 8]);
  const death = (killer: number, victim: number) => msg(["b", killer], ["b", victim], ["b", 0], ["str", "ak47"]);

  it("follows each teammate the server places, and drops them as they die or change sides", () => {
    let s = step(initialState(), "TeamInfo", msg(["b", 7], ["str", "CT"]));
    s = step(s, "TeamInfo", msg(["b", 8], ["str", "CT"]));
    s = step(s, "Radar", radar(7, 100, 200), 1000);
    s = step(s, "Radar", radar(8, -300, 50, 16), 1000);
    expect(s.radar.marks[7]!.to).toEqual({ x: 100, y: 200, z: 0 });
    expect(Object.keys(s.radar.marks)).toEqual(["7", "8"]);
    s = step(s, "DeathMsg", death(3, 7), 2000);
    expect(s.radar.marks[7]).toBeUndefined();
    s = step(s, "TeamInfo", msg(["b", 8], ["str", "TERRORIST"]));
    expect(s.radar.marks[8]).toBeUndefined();
  });

  it("keeps a mark when TeamInfo says the team it already has", () => {
    let s = step(initialState(), "TeamInfo", msg(["b", 7], ["str", "CT"]));
    s = step(s, "Radar", radar(7, 100, 200), 1000);
    expect(step(s, "TeamInfo", msg(["b", 7], ["str", "CT"]))).toBe(s);
  });

  it("shows the bomb where it was dropped or planted, until it's picked up, defused or blown", () => {
    let s = step(initialState(), "BombDrop", msg(["s", 80], ["s", 160], ["s", 0], ["b", 0]), 1000);
    expect(s.radar.bomb).toEqual({ x: 10, y: 20, z: 0, planted: false });
    expect(s.hud.bomb).toBe("none");
    s = step(s, "BombPickup", msg(), 2000);
    expect(s.radar.bomb).toBeNull();
    s = step(s, "BombDrop", msg(["s", 800], ["s", 1600], ["s", 8], ["b", 1]), 3000);
    expect(s.radar.bomb).toMatchObject({ x: 100, y: 200, planted: true });
    expect(s.hud.bomb).toBe("planted");
    s = step(s, "BombPickup", msg(), 4000);
    expect(s.radar.bomb).toBeNull();
    expect(s.hud.bomb).toBe("none");
  });

  it("leaves the radar alone for the planted bomb at 0, 0, 0 that hides the round clock", () => {
    const s = step(initialState(), "BombDrop", msg(["s", 0], ["s", 0], ["s", 0], ["b", 1]), 1000);
    expect(s.radar).toBe(initialState().radar);
  });

  it("starts afresh with a new life", () => {
    let s = step(initialState(), "Radar", radar(7, 100, 200), 1000);
    s = step(s, "BombDrop", msg(["s", 80], ["s", 160], ["s", 0], ["b", 0]), 1000);
    s = withRadarCleared(s);
    expect(s.radar).toEqual({ marks: {}, bomb: null, planted: null, blast: null });
    expect(withRadarCleared(s)).toBe(s);
  });
});

describe("the FPS counter's keys", () => {
  it("toggle it with Shift+F or F8, and leave F alone to the flashlight", () => {
    expect(routeKey("KeyF", true, ctx(), true)).toEqual({ take: true, fps: true });
    expect(routeKey("F8", true, ctx())).toEqual({ take: true, fps: true });
    expect(routeKey("F8", false, ctx())).toEqual({ take: true });
    expect(routeKey("KeyF", true, ctx())).toEqual({ take: false });
  });

  it("work over our screens", () => {
    expect(routeKey("F8", true, ctx({ buy: { open: true, first: null } }))).toEqual({ take: true, fps: true });
  });
});
