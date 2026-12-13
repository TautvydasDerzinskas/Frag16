// Zombie Plague's menus (ZP 5.0.8, in English), read for the shop board (design/zombie-menus.html, option B): the main
// menu as tiles, extra items with their price in ammo packs, zombie and human classes with a portrait of the model and
// their health, and the free weapon menus with the buy screen's pictures. Any other menu, and ZP in another language,
// stay the plain list. ZP writes each row as a name, then "\y" and a price or description, then "\w"; it writes your
// current class in red ("\r") and rows you can't pick in grey ("\d"). Pure, so it is unit tested.
import { imagePath } from "./buy";
import type { TextMenu } from "./menu";

export type ShopIcon =
  | "aim"
  | "pack"
  | "zombie"
  | "human"
  | "arrows"
  | "help"
  | "team"
  | "shield"
  | "vial"
  | "flame"
  | "bomb"
  | "eye";

/** What a card shows: a buy screen picture, a model posed for it, or one of our icons. */
export type ShopPicture =
  | { kind: "image"; path: string }
  /** `model` null is the player's own model. */
  | { kind: "figure"; model: string | null; sequence: string; frame?: number; blend?: number; held?: string }
  | { kind: "icon"; icon: ShopIcon };

export type ShopCard = {
  key: number;
  name: string;
  sub?: string;
  /** Price in ammo packs. */
  cost?: number;
  /** A class's health, as ZP 5.0.8 sets it. */
  health?: number;
  /** Your current class. */
  current: boolean;
  disabled: boolean;
  picture: ShopPicture;
};

export type ShopKind = "main" | "items" | "zombieClass" | "humanClass" | "weapons";
/** Rows that move around the menu (back, next, exit) or set it up (remember selection), shown in its footer. */
export type ShopNav = { key: number; label: string; disabled: boolean };
export type Shop = {
  kind: ShopKind;
  title: string;
  /** "1/2" on menus with pages. */
  page?: string;
  cards: ShopCard[];
  nav: ShopNav[];
  /** The toughest class's health, which the class bars measure against. */
  toughest?: number;
};

const ZOMBIE_MODEL = "zombie_source";

/** ZP 5.0.8's classes: their health, and the pose each class's card shows (all six zombies share one model). */
const CLASSES: {
  name: string;
  health: number;
  figure: Omit<Extract<ShopPicture, { kind: "figure" }>, "kind" | "model">;
}[] = [
  { name: "classic zombie", health: 1800, figure: { sequence: "ref_aim_knife", blend: 4 } },
  { name: "raptor zombie", health: 900, figure: { sequence: "run", frame: 8 } },
  { name: "light zombie", health: 1400, figure: { sequence: "jump", frame: 20 } },
  { name: "fat zombie", health: 2700, figure: { sequence: "ref_aim_knife", blend: 7 } },
  { name: "leech zombie", health: 1300, figure: { sequence: "ref_shoot_knife", frame: 12 } },
  { name: "rage zombie", health: 2250, figure: { sequence: "crouch_idle" } },
  {
    name: "classic human",
    health: 100,
    figure: { sequence: "ref_aim_carbine", blend: 4, held: "cstrike/models/p_m4a1.mdl" },
  },
  { name: "raptor human", health: 50, figure: { sequence: "run", frame: 8 } },
];

/** Weapon and item names, squeezed to letters and digits, to the buy screen's picture of the same thing. */
const PICTURES: [RegExp, string][] = [
  [/awp/, "awp"],
  [/m249/, "m249"],
  [/sg550/, "sg550"],
  [/g3sg1/, "g3sg1"],
  [/galil/, "galil"],
  [/famas/, "famas"],
  [/m4a1/, "m4a1"],
  [/ak47/, "ak47"],
  [/sg552/, "sg552"],
  [/aug/, "aug"],
  [/scout/, "scout"],
  [/xm1014/, "xm1014"],
  [/^m3/, "m3"],
  [/mac10/, "mac10"],
  [/tmp/, "tmp"],
  [/p90/, "p90"],
  [/mp5/, "mp5"],
  [/ump/, "ump45"],
  [/glock/, "glock18"],
  [/usp/, "usp45"],
  [/p228/, "p228"],
  [/deserteagle|deagle/, "deserteagle"],
  [/fiveseven/, "fiveseven"],
  [/elite/, "elites"],
  // ZP's grenades replace the game's: napalm the HE grenade, frost the flashbang, the flare the smoke grenade.
  [/hegrenade|napalm/, "hegrenade"],
  [/flashbang|frost/, "flashbang"],
  [/smokegrenade|flare/, "smokegrenade"],
  [/nightvision/, "nightvision"],
];

const ITEM_ICONS: [RegExp, ShopIcon][] = [
  [/antidote/, "vial"],
  [/madness/, "flame"],
  [/infection ?bomb/, "bomb"],
];

const MAIN_ICONS: [RegExp, ShopIcon][] = [
  [/buy weapons/, "aim"],
  [/extra items/, "pack"],
  [/zombie class/, "zombie"],
  [/human class/, "human"],
  [/unstuck/, "arrows"],
  [/help/, "help"],
  [/team/, "team"],
  [/spectator/, "eye"],
  [/admin/, "shield"],
];

const find = <T>(table: [RegExp, T][], text: string): T | undefined => table.find(([re]) => re.test(text))?.[1];

/** The kind of ZP menu a title names, its title as shown, and its page. */
function recognise(title: string): { kind: ShopKind; title: string; page?: string } | undefined {
  const paged = title.match(/^(.*?):?\s*(\d+\/\d+)$/);
  const name = (paged ? paged[1]! : title).replace(/:$/, "").trim();
  const page = paged?.[2];
  const at = <K extends ShopKind>(kind: K, shown = name) => ({ kind, title: shown, ...(page ? { page } : {}) });
  if (/^Zombie Plague\b/i.test(name)) return at("main");
  if (/^Buy Extra Items$/i.test(name)) return at("items");
  if (/^Choose Zombie Class$/i.test(name)) return at("zombieClass");
  if (/^Choose Human Class$/i.test(name)) return at("humanClass");
  const weapons = name.match(/^(Primary Weapon|Secondary Weapon|Grenades)\b/i);
  if (weapons) return at("weapons", weapons[1]!);
  return undefined;
}

/** Each item row's text as sent, colour codes and all, by its key (0 is 10). */
function rawRows(text: string): Map<number, string> {
  const rows = new Map<number, string>();
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const match = raw.match(/^(?:\s|\\[yrwdR])*(\d{1,2})\s*[.)]/);
    if (!match) continue;
    const key = Number(match[1]);
    rows.set(key === 0 ? 10 : key, raw.slice(match[0].length));
  }
  return rows;
}

/** A row cut where its colour changes: [colour, text] pairs, the first without a colour of its own. */
function segments(row: string): [string, string][] {
  const out: [string, string][] = [];
  let colour = "";
  let last = 0;
  for (const m of row.matchAll(/\\([yrwdR])/g)) {
    out.push([colour, row.slice(last, m.index)]);
    colour = m[1]!;
    last = m.index! + m[0].length;
  }
  out.push([colour, row.slice(last)]);
  return out;
}

/**
 * Splits a ZP row into name and detail (price or description), and says whether ZP wrote its name in red (your
 * class) or grey (not for you now: ZP greys the text, not the row's number, so the menu still lets you pick it).
 */
function splitRow(row: string, label: string): { name: string; detail?: string; red: boolean; grey: boolean } {
  const parts = segments(row);
  const coloured = (colour: string, list: [string, string][]) => list.some(([c, t]) => c === colour && t.trim());
  const yellow = parts.findIndex(([c, t], i) => i > 0 && c === "y" && t.trim());
  if (yellow > 0) {
    const before = parts.slice(0, yellow);
    return {
      name: before
        .map(([, t]) => t)
        .join("")
        .trim(),
      detail: parts[yellow]![1].trim(),
      red: coloured("r", before),
      grey: coloured("d", before),
    };
  }
  return { name: label, red: false, grey: coloured("d", parts) };
}

const NAV = /^(back|next|exit|next\s*\/\s*back|remember selection\b.*)$/i;

/** A ZP menu read as a shop, or undefined for any other menu. `text` is the menu as sent, `menu` as parsed. */
export function zombieShop(text: string, menu: TextMenu): Shop | undefined {
  const known = recognise(menu.title);
  if (!known) return undefined;
  const rows = rawRows(text);
  const cards: ShopCard[] = [];
  const nav: ShopNav[] = [];
  for (const item of menu.items) {
    if (item.key === 10 || NAV.test(item.label)) {
      nav.push({ key: item.key, label: item.label, disabled: item.disabled });
      continue;
    }
    const { name, detail, red, grey } = splitRow(rows.get(item.key) ?? "", item.label);
    cards.push(card(known.kind, item.key, name, detail, red, item.disabled || grey));
  }
  const healths = cards.map((c) => c.health ?? 0);
  return { ...known, cards, nav, ...(healths.some((h) => h > 0) ? { toughest: Math.max(...healths) } : {}) };
}

function card(
  kind: ShopKind,
  key: number,
  name: string,
  detail: string | undefined,
  red: boolean,
  disabled: boolean,
): ShopCard {
  const squeezed = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const lower = name.toLowerCase();
  const base = { key, current: false, disabled };
  switch (kind) {
    case "main":
      return { ...base, name, picture: { kind: "icon", icon: find(MAIN_ICONS, lower) ?? "pack" } };
    case "items": {
      // A grey row comes without ZP's colours: its price is the number at its end.
      const priced = detail === undefined ? name.match(/^(.*\S)\s+(\d+)$/) : null;
      const shown = priced ? priced[1]! : name;
      const cost = Number.parseInt(priced ? priced[2]! : (detail ?? ""), 10);
      const image = find(PICTURES, shown.toLowerCase().replace(/[^a-z0-9]/g, ""));
      return {
        ...base,
        name: shown,
        ...(Number.isFinite(cost) ? { cost } : {}),
        picture: image
          ? { kind: "image", path: imagePath(image) }
          : { kind: "icon", icon: find(ITEM_ICONS, shown.toLowerCase()) ?? "pack" },
      };
    }
    case "zombieClass":
    case "humanClass": {
      const zombie = kind === "zombieClass";
      // A grey row runs name and description together; ZP's own names say where to cut.
      const known = CLASSES.find((c) => lower === c.name || (detail === undefined && lower.startsWith(`${c.name} `)));
      const shown = detail === undefined && known ? name.slice(0, known.name.length) : name;
      const sub = (detail ?? (known ? name.slice(known.name.length) : "")).replace(/^=+|=+$/g, "").trim();
      const figure = known?.figure ?? (zombie ? CLASSES[0]!.figure : { sequence: "ref_aim_carbine", blend: 4 });
      return {
        ...base,
        name: shown,
        current: red,
        ...(sub ? { sub } : {}),
        ...(known ? { health: known.health } : {}),
        picture: { kind: "figure", model: zombie ? ZOMBIE_MODEL : null, ...figure },
      };
    }
    case "weapons": {
      const image = find(PICTURES, squeezed);
      return {
        ...base,
        name,
        sub: "Free",
        picture: image ? { kind: "image", path: imagePath(image) } : { kind: "icon", icon: "aim" },
      };
    }
  }
}
