/** Names and kill feed codes shared by the inventory and GunGame, by CSW id. */
export const WEAPONS = {
  1: { name: "P228", feed: "p228" },
  3: { name: "Scout", feed: "scout" },
  4: { name: "HE grenade", feed: "grenade" },
  5: { name: "XM1014", feed: "xm1014" },
  7: { name: "MAC-10", feed: "mac10" },
  8: { name: "AUG", feed: "aug" },
  10: { name: "Dual Elites", feed: "elite" },
  11: { name: "Five-SeveN", feed: "fiveseven" },
  12: { name: "UMP45", feed: "ump45" },
  13: { name: "SG 550", feed: "sg550" },
  14: { name: "Galil", feed: "galil" },
  15: { name: "FAMAS", feed: "famas" },
  16: { name: "USP", feed: "usp" },
  17: { name: "Glock", feed: "glock18" },
  18: { name: "AWP", feed: "awp" },
  19: { name: "MP5", feed: "mp5navy" },
  20: { name: "M249", feed: "m249" },
  21: { name: "M3", feed: "m3" },
  22: { name: "M4A1", feed: "m4a1" },
  23: { name: "TMP", feed: "tmp" },
  24: { name: "G3SG1", feed: "g3sg1" },
  26: { name: "Desert Eagle", feed: "deagle" },
  27: { name: "SG 552", feed: "sg552" },
  28: { name: "AK-47", feed: "ak47" },
  29: { name: "Knife", feed: "knife" },
  30: { name: "P90", feed: "p90" },
} as const;

export type WeaponId = keyof typeof WEAPONS;

/** Standard magazine sizes (ReGameDLL's weapontype.h), also the scale of the ammunition stripe. */
const MAGAZINES = {
  1: 13,
  3: 10,
  5: 7,
  7: 30,
  8: 30,
  10: 30,
  11: 20,
  12: 25,
  13: 30,
  14: 35,
  15: 25,
  16: 12,
  17: 20,
  18: 10,
  19: 30,
  20: 100,
  21: 8,
  22: 30,
  23: 30,
  24: 20,
  26: 7,
  27: 30,
  28: 30,
  30: 50,
} satisfies Record<Exclude<WeaponId, 4 | 29>, number>;

export function magazine(weapon: number, clip: number) {
  if (clip < 0 || !Object.hasOwn(MAGAZINES, weapon)) return null;
  const id = weapon as keyof typeof MAGAZINES;
  const capacity = MAGAZINES[id];
  // One stripe per round, or per group of ten for the M249.
  return { name: WEAPONS[id].name, capacity, stripes: capacity === 100 ? 10 : capacity };
}
