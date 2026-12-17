// The inventory follows the same CSW bits the client uses for weapon switching. A reserve can outlive
// the gun it goes with, and more than one gun can draw from the same reserve.
import { GRENADES } from "./grenades";
import type { MatchState } from "./state";
import { WEAPONS, type WeaponId } from "./weapons";

const PRIMARY = [3, 5, 7, 8, 12, 13, 14, 15, 18, 19, 20, 21, 22, 23, 24, 27, 28, 30] as const;
const PISTOLS = [1, 10, 11, 16, 17, 26] as const;
const ITEMS = {
  ...WEAPONS,
  6: { name: "C4", feed: "c4" },
  9: { name: "Smoke grenade", feed: "smokegrenade" },
  25: { name: "Flashbang", feed: "flashbang" },
  nvg: { name: "Night vision", feed: "nvg" },
} as const;

export type InventoryIcon = (typeof ITEMS)[keyof typeof ITEMS]["feed"];
export type InventoryItem = {
  key: 1 | 2 | 3 | 4 | 5 | "N";
  name: string;
  icon: InventoryIcon;
  active: boolean;
  count?: number;
};

export function inventory(
  bits: number,
  ammo: MatchState["ammo"],
  active: number,
  nightVision: MatchState["hud"]["nightVision"],
): InventoryItem[] {
  const items: InventoryItem[] = [];
  const has = (id: number) => (bits & (1 << id)) !== 0;
  const count = (id: number) => ammo.count[ammo.byWeapon[id] ?? -1] ?? 0;
  function add(id: keyof typeof ITEMS, key: InventoryItem["key"], count?: number) {
    const { name, feed } = ITEMS[id];
    items.push({ key, name, icon: feed, active: id === "nvg" ? nightVision === "on" : id === active, count });
  }
  function gun(ids: readonly WeaponId[], key: 1 | 2) {
    const id = ids.find((id) => id === active && has(id)) ?? ids.find(has);
    if (id) add(id, key, count(id));
  }
  gun(PRIMARY, 1);
  gun(PISTOLS, 2);
  if (has(29)) add(29, 3);
  for (const { id } of GRENADES) {
    if (has(id) && count(id) > 0) add(id, 4, count(id));
  }
  if (has(6)) add(6, 5);
  if (nightVision !== "none") add("nvg", "N");
  return items;
}
