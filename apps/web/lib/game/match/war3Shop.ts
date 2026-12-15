// War3FT's two item shops (menus.inl MENU_Shopmenu), shown in our buy screen as categories 9 and 0 and on their own
// when the server opens one (design/war3-shop-races.html, option 2A). Each page has nine items in War3FT's order
// (items.h ITEM_*); an item is bought by choosing its number in War3FT's menu, so the server checks money, buy zone and
// the rest, and says why it won't. Prices come from War3FT's menu when it's open, and from War3FT's own sums until it
// arrives (items.inl ITEM_Cost). Pure, so it is unit tested.
import { ITEMS, type War3Status } from "./war3";

export type ShopPage = 1 | 2;

export type ShopItem = {
  /** As the status line's items are keyed (war3.ts ITEMS), for "you have it". */
  key: string;
  name: string;
  /** What it does, in a few words (lang war3FT.txt ITEM_I_n, without the server's numbers). */
  about: string;
  /** Full price (items.inl). */
  cost: number;
};

const item = (short: string, about: string, cost: number): ShopItem => {
  const known = ITEMS[short]!;
  return { key: known.key, name: known.name, about, cost };
};

/** Each page's items, in War3FT's order: an item's place is its key in War3FT's menu. */
export const SHOP_ITEMS: Readonly<Record<ShopPage, readonly ShopItem[]>> = {
  1: [
    item("Ankh", "Die and get your gear back next round", 1500),
    item("Boots", "Run faster with every weapon", 2500),
    item("Claw", "Extra damage on every hit", 1000),
    item("Cloak", "Partly invisible; more with the knife", 800),
    item("Mask", "Heal from the damage you deal", 2000),
    item("Necklace", "Charges that block enemy ultimates", 800),
    item("Orb", "Slows the enemies you hit", 2000),
    item("Periapt", "Extra health", 1000),
    item("Tome", "XP at once; used on purchase", 4000),
  ],
  2: [
    item("Scroll", "Respawn once after you die", 6000),
    item("Protectant", "Less damage from moles", 1500),
    item("Helm", "Charges that block headshots", 3000),
    item("Amulet", "Silent running and ladders", 1500),
    item("Sock", "Jump higher", 1500),
    item("Gloves", "A fresh HE grenade every few seconds", 1750),
    item("Ring", "+1 HP every 2 s; up to 5 rings", 1000),
    item("Chameleon", "Look like the enemy", 4500),
    item("Mole", "Start next round in the enemy spawn", 16000),
  ],
};

/** The console command that opens each page: - and =, and 9 and 0 in our buy screen. */
export const SHOP_COMMANDS: Readonly<Record<ShopPage, string>> = { 1: "shopmenu", 2: "shopmenu2" };

/** The buy screen's category key for each page (0 as 10), after the game's own categories, which end at 8. */
export const SHOP_KEYS: Readonly<Record<ShopPage, number>> = { 1: 9, 2: 10 };

/** The page a buy screen category key opens, if it is one of War3FT's. */
export function shopPageOf(key: number | null): ShopPage | null {
  if (key === SHOP_KEYS[1]) return 1;
  if (key === SHOP_KEYS[2]) return 2;
  return null;
}

/**
 * War3FT's price for a race's level (items.inl ITEM_Cost): 70% of full price at level 0, rising evenly to full price
 * at level 10. With no race, full price.
 */
export function itemPrice(cost: number, race: number, level: number): number {
  return race === 0 ? cost : Math.round(cost * (0.7 + level * 0.03));
}

/** One of the page's items as the buy screen shows it. */
export type ShopOffer = {
  /** Its number in War3FT's menu (1–9). */
  key: number;
  item: ShopItem;
  price: number;
  /** War3FT won't sell it here (it greys it out). */
  disabled: boolean;
};

export type War3Shop = { page: ShopPage; offers: ShopOffer[] };

/** The page with War3FT's prices for the player's race and level, while War3FT's own menu is on its way. */
export function shopFor(page: ShopPage, war3: Pick<War3Status, "race" | "level"> | null): War3Shop {
  return {
    page,
    offers: SHOP_ITEMS[page].map((item, i) => ({
      key: i + 1,
      item,
      price: war3 ? itemPrice(item.cost, war3.race, war3.level) : item.cost,
      disabled: false,
    })),
  };
}

const COLOURS = /\\[yrwdR]/g;

/**
 * War3FT's shop menu as data, or undefined for any other menu. It reads "\yShopmenu 1\R$  Cost", then a row per item:
 * "\w1. Ankh of Reincarnation\y\R1230", grey ("\d") where War3FT won't sell it, then "\w0. Exit". Its item names
 * aren't read: the order is War3FT's own, and its language file misspells one.
 */
export function war3ShopMenu(text: string): War3Shop | undefined {
  const lines = text.replace(/\r/g, "").split("\n");
  const title = (lines.find((line) => line.replace(COLOURS, "").trim() !== "") ?? "")
    .replace(/\\R.*$/, "")
    .replace(COLOURS, "")
    .trim();
  const page = title === "Shopmenu 1" ? 1 : title === "Shopmenu 2" ? 2 : null;
  if (page === null) return undefined;
  const offers: ShopOffer[] = [];
  for (const line of lines) {
    const row = line.match(/^((?:\\[yrwd])*)([1-9])\.\s*.*\\R\s*(\d+)\s*$/);
    if (!row) continue;
    const key = Number(row[2]);
    const shopItem = SHOP_ITEMS[page][key - 1];
    if (!shopItem) return undefined;
    offers.push({ key, item: shopItem, price: Number(row[3]), disabled: row[1]!.includes("\\d") });
  }
  return offers.length === SHOP_ITEMS[page].length ? { page, offers } : undefined;
}

/** How many of the item the player has: 1 for an item without charges, its charges for one with; 0 if none. */
export function owned(war3: War3Status | null, key: string): number {
  const found = war3?.items.find((i) => i.key === key);
  return found ? (found.charges ?? 1) : 0;
}
