// CSDM (deathmatch), as Frag16 Server's plugin (apps/server/native/plugins/frag16_csdm.sma) runs it: no rounds, back a
// second after dying, protected for two seconds or until firing, with free guns of the player's choice. The plugin
// sends each spawn, protection and wait as StatusValue slots 54 to 56 and the scoreboard mode in slot 137,
// and takes the guns as "csdm_guns <primary> <pistol>", which it keeps for the rest of the visit. The HUD shows the
// guns in a quick bar at each spawn and a loadout screen on B (design/csdm-guns.html, option B). Pure, so it is
// unit tested.
import { imagePath } from "./buy";
import type { InventoryIcon } from "./inventory";

/** The plugin's slots, as frag16_csdm.sma numbers them. */
export const CSDM_SLOTS = { spawn: 54, protect: 55, respawn: 56, freeForAll: 137 } as const;

export const isCsdmSlot = (index: number): boolean =>
  (index >= CSDM_SLOTS.spawn && index <= CSDM_SLOTS.respawn) || index === CSDM_SLOTS.freeForAll;

export type Csdm = {
  /** Older servers don't send the mode. Keep their two team lists. */
  freeForAll: boolean;
  /** The plugin's count of our spawns; each new one is a spawn. */
  spawns: number;
  /** When we last spawned (ms, the reducer's clock); null before the first. */
  spawnAt: number | null;
  /** Protected after a spawn, until it ends or we fire. */
  protected: boolean;
  /** When we come back (ms), while dead; null while alive. */
  backAt: number | null;
};

export const initialCsdm = (): Csdm => ({
  freeForAll: false,
  spawns: 0,
  spawnAt: null,
  protected: false,
  backAt: null,
});

/** One plugin slot into the state; the same object when nothing changed. */
export function applyCsdmSlot(csdm: Csdm | null, index: number, value: number, now: number): Csdm {
  const before = csdm ?? initialCsdm();
  const n = value & 0xffff;
  let change: Partial<Csdm>;
  switch (index) {
    case CSDM_SLOTS.freeForAll:
      change = { freeForAll: n !== 0 };
      break;
    case CSDM_SLOTS.spawn:
      change = n === before.spawns ? {} : { spawns: n, spawnAt: now, backAt: null };
      break;
    case CSDM_SLOTS.protect:
      change = { protected: n === 1 };
      break;
    case CSDM_SLOTS.respawn:
      change = { backAt: n > 0 ? now + n * 1000 : null };
      break;
    default:
      return before;
  }
  const after = { ...before, ...change };
  return csdm && (Object.keys(change) as (keyof Csdm)[]).every((k) => before[k] === after[k]) ? csdm : after;
}

/** Each team's kills, for the strip in place of rounds won: the scoreboard's frags of its players. */
export function teamKills(players: Readonly<Record<number, { team: string; frags: number }>>): {
  T: number;
  CT: number;
} {
  const kills = { T: 0, CT: 0 };
  for (const { team, frags } of Object.values(players)) if (team === "T" || team === "CT") kills[team] += frags;
  return kills;
}

/** Whole seconds until we're back, counting down to 1; null when not waiting. */
export function secondsBack(csdm: Csdm | null, now: number): number | null {
  if (!csdm || csdm.backAt === null) return null;
  return Math.max(1, Math.ceil((csdm.backAt - now) / 1000));
}

// ---- Guns ----

/** A gun by the plugin's name for it (csdm.inc: a classname without "weapon_"), with the buy screen's picture. */
export type Gun = { id: InventoryIcon; name: string; image: string };
export type GunSlot = "primary" | "pistol";
export type GunGroup = { key: number; title: string; icon: InventoryIcon; slot: GunSlot; guns: readonly Gun[] };

const gun = (id: InventoryIcon, name: string, image: string): Gun => ({ id, name, image: imagePath(image) });

/** The loadout screen's categories, numbered as the buy screen's are where they match. */
export const GUN_GROUPS: readonly GunGroup[] = [
  {
    key: 1,
    title: "Pistols",
    icon: "deagle",
    slot: "pistol",
    guns: [
      gun("glock18", "Glock 18", "glock18"),
      gun("usp", "USP", "usp45"),
      gun("p228", "P228", "p228"),
      gun("deagle", "Desert Eagle", "deserteagle"),
      gun("fiveseven", "Five-SeveN", "fiveseven"),
      gun("elite", "Dual Elites", "elites"),
    ],
  },
  {
    key: 2,
    title: "Shotguns",
    icon: "m3",
    slot: "primary",
    guns: [gun("m3", "M3", "m3"), gun("xm1014", "XM1014", "xm1014")],
  },
  {
    key: 3,
    title: "SMGs",
    icon: "mp5navy",
    slot: "primary",
    guns: [
      gun("mac10", "MAC-10", "mac10"),
      gun("tmp", "TMP", "tmp"),
      gun("mp5navy", "MP5", "mp5"),
      gun("ump45", "UMP45", "ump45"),
      gun("p90", "P90", "p90"),
    ],
  },
  {
    key: 4,
    title: "Rifles",
    icon: "ak47",
    slot: "primary",
    guns: [
      gun("galil", "Galil", "galil"),
      gun("famas", "FAMAS", "famas"),
      gun("ak47", "AK-47", "ak47"),
      gun("m4a1", "M4A1", "m4a1"),
      gun("sg552", "SG 552", "sg552"),
      gun("aug", "AUG", "aug"),
    ],
  },
  {
    key: 5,
    title: "Snipers",
    icon: "awp",
    slot: "primary",
    guns: [
      gun("scout", "Scout", "scout"),
      gun("awp", "AWP", "awp"),
      gun("g3sg1", "G3SG1", "g3sg1"),
      gun("sg550", "SG 550", "sg550"),
    ],
  },
  { key: 6, title: "Machine gun", icon: "m249", slot: "primary", guns: [gun("m249", "M249", "m249")] },
];

const ALL = GUN_GROUPS.flatMap((g) => g.guns.map((x) => ({ ...x, slot: g.slot })));
export const findGun = (id: string | null, slot: GunSlot): Gun | undefined =>
  ALL.find((x) => x.id === id && x.slot === slot);

/** The guns to come back with; null for none (no primary, or the team's own pistol). */
export type Loadout = { primary: string | null; pistol: string | null };

/** The command the plugin takes: "-" for none. */
export const gunsCommand = (loadout: Loadout): string => `csdm_guns ${loadout.primary ?? "-"} ${loadout.pistol ?? "-"}`;

/** Kept as "<primary> <pistol>", as the command takes them. */
export const serializeLoadout = (loadout: Loadout): string => `${loadout.primary ?? "-"} ${loadout.pistol ?? "-"}`;

/** A kept loadout; null when there's none or it names guns the plugin doesn't offer. */
export function parseLoadout(text: string | null | undefined): Loadout | null {
  const [primary, pistol, extra] = (text ?? "").trim().split(/\s+/);
  if (primary === undefined || pistol === undefined || extra !== undefined) return null;
  const read = (id: string, slot: GunSlot) => (id === "-" ? null : findGun(id, slot) ? id : undefined);
  const p = read(primary, "primary");
  const s = read(pistol, "pistol");
  return p === undefined || s === undefined || (p === null && s === null) ? null : { primary: p, pistol: s };
}

/** The guns in words, as the quick bar and the screen's Enter show them. */
export function loadoutName(loadout: Loadout): string {
  const primary = findGun(loadout.primary, "primary")?.name;
  const pistol = findGun(loadout.pistol, "pistol")?.name ?? "your team's pistol";
  return primary ? `${primary} + ${pistol}` : pistol.charAt(0).toUpperCase() + pistol.slice(1);
}

// ---- The quick bar and the loadout screen ----

/** The plugin equips changes immediately for this long after spawning. */
export const CHANGE_MS = 10_000;

/** How long the quick bar shows after a spawn. */
export const QUICK_MS = 3000;

export const quickBarShows = (csdm: Csdm | null, now: number): boolean =>
  csdm?.spawnAt != null && csdm.backAt === null && now - csdm.spawnAt < QUICK_MS;

/**
 * What a spawn does. The plugin keeps our guns for the visit once told, so a kept loadout goes to it on the first
 * spawn only; it arms us with them at once. Without a primary, the picker opens, keeping any saved pistol as a draft.
 * Later spawns show the quick bar with the guns we come back with.
 */
export function onSpawn(told: boolean, kept: Loadout | null): { command?: string; open?: true; quick?: true } {
  if (told) return { quick: true };
  return kept?.primary ? { command: gunsCommand(kept), quick: true } : { open: true };
}

/** The loadout screen: the chosen category, and the guns picked so far. */
export type LoadoutScreen = { group: number | null; draft: Loadout };

export const openLoadout = (kept: Loadout | null): LoadoutScreen => ({
  group: null,
  draft: kept ?? { primary: null, pistol: null },
});

export type LoadoutKey = {
  /** The screen as it stays; null closes it. */
  screen: LoadoutScreen | null;
  /** The guns taken, for the plugin and to keep. */
  take?: Loadout;
};

/**
 * A key in the open loadout screen, with the digit it types (keys.ts digitOf). A digit picks a category, then a gun in
 * it. A primary moves on to pistols. A pistol confirms the pair, or returns to categories if picked first.
 * Enter accepts a primary with the current pistol (the team default if unset). Backspace
 * goes back to the categories, and Esc or B closes without a change. Every other key stays with the screen.
 */
export function loadoutKey(screen: LoadoutScreen, code: string, digit: number | null): LoadoutKey {
  if (code === "Escape" || code === "KeyB") return { screen: null };
  if (code === "Enter" || code === "NumpadEnter")
    return screen.draft.primary ? { screen: null, take: screen.draft } : { screen };
  if (code === "Backspace") return { screen: { ...screen, group: null } };
  if (digit === null) return { screen };
  if (screen.group === null) {
    return GUN_GROUPS.some((g) => g.key === digit) ? { screen: { ...screen, group: digit } } : { screen };
  }
  return pickGun(screen, screen.group, digit);
}

/** A gun clicked or typed: `index` counts from 1 in its category. */
export function pickGun(screen: LoadoutScreen, group: number, index: number): LoadoutKey {
  const chosen = GUN_GROUPS.find((g) => g.key === group);
  const picked = chosen?.guns[index - 1];
  if (!chosen || !picked) return { screen };
  if (chosen.slot === "pistol") {
    const draft = { ...screen.draft, pistol: picked.id };
    return draft.primary ? { screen: null, take: draft } : { screen: { group: null, draft } };
  }
  return { screen: { group: 1, draft: { ...screen.draft, primary: picked.id } } };
}
