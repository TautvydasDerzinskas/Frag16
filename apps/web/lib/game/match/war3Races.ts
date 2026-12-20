// War3FT's races as the race picker and the HUD's action slots show them (design/war3-shop-races.html, options 1C and
// 3C): each race's skills and ultimate (lang war3FT.txt SKILL_n), the race key's command, and War3FT's race menu
// (menus.inl MENU_ChangeRace) read as data. The menu's format and English names are War3FT's own; a menu in another
// language stays the plain list. Pure, so it is unit tested.
import { RACES } from "./war3";

/** War3FT's ultimates open at this level (constants.inl MIN_ULT_LEVEL). */
export const ULTIMATE_LEVEL = 6;

/** The command War3FT runs a player's ultimate with; middle click sends it on War3FT servers, for every race. */
export const ULTIMATE_COMMAND = "ultimate";

export type RaceSkills = {
  /** The three skills a player puts points in. */
  skills: readonly string[];
  /** A hero's fourth skill, always on. */
  passive?: string;
  /** The ultimate's name; the Chameleon borrows another race's. */
  ultimate: string;
};

/** By race id (1–9), as War3FT lists them (skill_manager.inl). */
export const RACE_SKILLS: Readonly<Record<number, RaceSkills>> = {
  1: { skills: ["Vampiric Aura", "Unholy Aura", "Levitation"], ultimate: "Suicide Bomber" },
  2: { skills: ["Invisibility", "Devotion Aura", "Bash"], ultimate: "Teleport" },
  3: { skills: ["Critical Strike", "Critical Grenade", "Equipment Reincarnation"], ultimate: "Chain Lightning" },
  4: { skills: ["Evasion", "Thorns Aura", "Trueshot Aura"], ultimate: "Entangle Roots" },
  5: { skills: ["Phoenix", "Banish", "Siphon Mana"], passive: "Resistant Skin", ultimate: "Immolate" },
  6: { skills: ["Healing Wave", "Hex", "Serpent Ward"], passive: "Unstable Concoction", ultimate: "Big Bad Voodoo" },
  7: { skills: ["Fan of Knives", "Blink", "Shadow Strike"], passive: "Hardened Skin", ultimate: "Vengeance" },
  8: {
    skills: ["Impale", "Spiked Carapace", "Carrion Beetles"],
    passive: "Orb of Annihilation",
    ultimate: "Locust Swarm",
  },
  9: { skills: ["Skills from the other races"], ultimate: "Ultimate" },
};

/**
 * What the race key (H) does, by race: a Shadow Hunter plants a Serpent Ward (War3FT's "ability"), an Undead turns
 * levitation on or off. Other races have nothing for it, and H goes on to the game.
 */
export const RACE_ACTIONS: Readonly<Record<number, { command: string; name: string }>> = {
  1: { command: "levitation", name: "Levitation" },
  6: { command: "ability", name: "Serpent Ward" },
};

/** A race in War3FT's race menu. */
export type RaceChoice = {
  /** The menu key that picks it (1–9, 10 for 0). */
  key: number;
  race: number;
  /** XP saved for the race, where the server saves XP; null where it doesn't. */
  xp: number | null;
  /** The player's race now (War3FT writes it grey). */
  current: boolean;
  /** The race the player changes to at the next round (War3FT writes it red). */
  next: boolean;
};

export type RaceMenu = {
  races: RaceChoice[];
  /** The key that has War3FT pick a race; null when the menu lacks it. */
  auto: number | null;
  /** The key that closes the menu, offered when there are fewer than nine races; null otherwise. */
  cancel: number | null;
  /** The server saves XP, so the menu has the experience column. */
  saved: boolean;
};

/** A row's leading colour codes, its number and the rest. */
const ROW = /^((?:\\[yrwdR])*)(\d{1,2})\.\s*(.*)$/;
const COLOURS = /\\[yrwdR]/g;

/** War3FT's race menu as data, or undefined for any other menu. `text` is the menu as sent, colour codes and all. */
export function war3RaceMenu(text: string): RaceMenu | undefined {
  const lines = text.replace(/\r/g, "").split("\n");
  const title = lines.find((line) => line.replace(COLOURS, "").trim() !== "") ?? "";
  const heading = title
    .replace(/\\R.*$/, "")
    .replace(COLOURS, "")
    .trim();
  if (!heading.startsWith("Select Race:")) return undefined;
  const saved = title.includes("\\R");
  const menu: RaceMenu = { races: [], auto: null, cancel: null, saved };
  for (const line of lines) {
    const row = line.match(ROW);
    if (!row) continue;
    const number = Number(row[2]);
    const key = number === 0 ? 10 : number;
    // The name, then "\R" and the race's XP (a space where XP isn't saved).
    const [label = "", xpText] = row[3]!.split("\\R");
    const name = label.replace(COLOURS, "").trim();
    if (name === "Auto-select") menu.auto = key;
    else if (name === "Cancel") menu.cancel = key;
    else {
      const race = RACES.findIndex((r, id) => id > 0 && r.name === name);
      if (race < 1) return undefined;
      const xp = xpText?.replace(COLOURS, "").trim() ?? "";
      menu.races.push({
        key,
        race,
        xp: saved && /^\d+$/.test(xp) ? Number(xp) : null,
        // Grey before the name and after it: grey before it and yellow after is a race the server holds back.
        current: row[1]!.includes("\\d") && /\\d\s*$/.test(label),
        next: row[1]!.includes("\\r"),
      });
    }
  }
  return menu.races.length > 0 ? menu : undefined;
}

/** War3FT's heroes (races 5 and up) come after its four original races, under their own heading. */
export const isHero = (race: number): boolean => race >= 5;

/** Which race the strip opens first: the one the player changes to, else their race, else the first. */
export function firstFocus(menu: RaceMenu): number {
  const index = menu.races.findIndex((r) => r.next);
  if (index >= 0) return index;
  return Math.max(
    0,
    menu.races.findIndex((r) => r.current),
  );
}

/** The strip's open race after an arrow key, wrapping at either end. */
export const moveFocus = (menu: RaceMenu, focus: number, by: -1 | 1): number =>
  (focus + by + menu.races.length) % menu.races.length;

/** The buy screen as it stands once a race menu shows: closed, so the race picker has the keyboard. */
export const buyUnderRaceMenu = <B extends { open: boolean; first: number | null }>(
  buy: B,
  raceMenu: RaceMenu | undefined,
): B | { open: false; first: null } => (raceMenu && buy.open ? { open: false, first: null } : buy);
