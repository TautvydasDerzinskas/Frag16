// Menus the server sends as text (ShowMenu): AMX Mod X plugin menus, and the game's own team, skin, buy and radio
// menus, which arrive as localisation tokens such as "#Team_Select".
import type { Lexicon } from "./lexicon";
import type { ShowMenu } from "./messages";

export type MenuItem = {
  key: number;
  label: string;
  disabled: boolean;
  /** A heading shown above this item. */ section?: string;
};
export type TextMenu = { title: string; items: MenuItem[]; notes: string[] };

/** Which of our screens replaces a game menu, by its token; undefined for plugin menus. */
export type GameMenu = "team" | "skin" | "buy";

export function gameMenu(text: string): GameMenu | undefined {
  const token = text.trim().split(/\s/, 1)[0] ?? "";
  if (!token.startsWith("#")) return undefined;
  if (/^#(IG_)?Team_Select/i.test(token)) return "team";
  if (/^#(Terrorist|CT)_Select/i.test(token)) return "skin";
  if (/^#(Buy|AS_Buy|DCT_Buy|DT_Buy|VIP_Buy)/i.test(token)) return "buy";
  return undefined;
}

/** The radio menus: #RadioA, #RadioB and #RadioC, opened on Z, X and V (C crouches: engine/startup.ts). */
export type RadioMenu = "A" | "B" | "C";

export function radioMenu(text: string): RadioMenu | undefined {
  return text
    .trim()
    .match(/^#Radio([ABC])$/i)?.[1]!
    .toUpperCase() as RadioMenu | undefined;
}

/**
 * A radio menu arrives as its name alone; its words are in the game files (titles.txt), so they go with it to the
 * store, which then holds it as a text menu our radio card shows.
 */
export function withMenuWords(menu: ShowMenu, words: Lexicon): ShowMenu {
  if (menu.more || !radioMenu(menu.text)) return menu;
  const found = words.word(menu.text.trim());
  return found ? { ...menu, words: found } : menu;
}

/**
 * A menu the game draws itself: a lone localisation token we have no screen for, or a radio menu whose words the game
 * files lack. The game's own menu shows it, as on any client.
 */
export function nativeMenu(text: string): boolean {
  const token = text.trim();
  return /^#\S+$/.test(token) && gameMenu(token) === undefined;
}

/** AMX Mod X colour codes: \y yellow, \r red, \w white, \d grey (disabled), \R right-aligns the rest. */
const COLOUR = /\\[yrwdR]/g;

/** Parses a text menu: the first line is its title, numbered lines are items, lines between items head the next item, and lines after the last item are notes. */
export function parseTextMenu(text: string): TextMenu {
  const lines = text.replace(/\r/g, "").split("\n");
  let title = "";
  const items: MenuItem[] = [];
  let pending: string[] = [];
  for (const raw of lines) {
    // "\d1. Item" or "\r1.\d Item": grey number or grey label.
    const disabled = /^(\s|\\[yrwR])*(\\d\s*\d{1,2}\s*[.)]|\d{1,2}\s*[.)]\s*\\d)/.test(raw);
    const line = raw.replace(COLOUR, "").trim();
    if (!line) continue;
    const item = line.match(/^(\d{1,2})\s*[.)]\s*(.*)$/);
    if (item) {
      const key = Number(item[1]);
      const section = pending.length ? pending.join(" ") : undefined;
      items.push({ key: key === 0 ? 10 : key, label: item[2]!.trim(), disabled, ...(section ? { section } : {}) });
      pending = [];
    } else if (!title && !items.length) title = line;
    else pending.push(line);
  }
  return { title, items, notes: pending };
}

/** The key that picks menu item `key` (10 is the 0 key). */
export const keyLabel = (key: number) => (key === 10 ? "0" : String(key));

/** Whether bit `key` is set in the menu's valid-keys mask (bit 0 is key 1, bit 9 is key 0). */
export const keyAllowed = (mask: number, key: number) => (mask & (1 << (key - 1))) !== 0;
