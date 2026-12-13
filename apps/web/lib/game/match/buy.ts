// What the buy screen offers, and the two-digit codes typed after B (design/buy-screen.html, option B: the
// categories, then the chosen category's items). Codes number each team's own list, so B 4 3 is the team's main
// rifle (AK-47 or M4A1). Commands are the game's buy commands; images are the game's own buy-menu pictures
// (gfx/vgui), which come with the game files.

export type BuyTeam = "T" | "CT";
export type BuyItem = { code: string; name: string; price: number; command: string; image: string };
export type BuyGroup = { key: number; title: string; items: BuyItem[] };

/** What the server allows beyond the stock list. */
export type BuyRules = {
  /** The CT tactical shield. */
  shield: boolean;
};

/**
 * Servers leave the shield off unless they turn it on. Until servers publish their settings (friendly fire, the
 * shield and the like), the buy screen assumes the default.
 */
export const DEFAULT_RULES: BuyRules = { shield: false };

type Entry = { name: string; price: number; command: string; image: string; team?: BuyTeam; rule?: keyof BuyRules };

const groups: { key: number; title: string; entries: Entry[] }[] = [
  {
    key: 1,
    title: "Pistols",
    entries: [
      { name: "Glock 18", price: 400, command: "glock", image: "glock18" },
      { name: "USP", price: 500, command: "usp", image: "usp45" },
      { name: "P228", price: 600, command: "p228", image: "p228" },
      { name: "Desert Eagle", price: 650, command: "deagle", image: "deserteagle" },
      { name: "Dual Elites", price: 800, command: "elites", image: "elites", team: "T" },
      { name: "Five-SeveN", price: 750, command: "fiveseven", image: "fiveseven", team: "CT" },
    ],
  },
  {
    key: 2,
    title: "Shotguns",
    entries: [
      { name: "M3", price: 1700, command: "m3", image: "m3" },
      { name: "XM1014", price: 3000, command: "xm1014", image: "xm1014" },
    ],
  },
  {
    key: 3,
    title: "SMGs",
    entries: [
      { name: "MAC-10", price: 1400, command: "mac10", image: "mac10", team: "T" },
      { name: "TMP", price: 1250, command: "tmp", image: "tmp", team: "CT" },
      { name: "MP5", price: 1500, command: "mp5", image: "mp5" },
      { name: "UMP45", price: 1700, command: "ump45", image: "ump45" },
      { name: "P90", price: 2350, command: "p90", image: "p90" },
    ],
  },
  {
    key: 4,
    title: "Rifles",
    entries: [
      { name: "Galil", price: 2000, command: "galil", image: "galil", team: "T" },
      { name: "FAMAS", price: 2250, command: "famas", image: "famas", team: "CT" },
      { name: "Scout", price: 2750, command: "scout", image: "scout" },
      { name: "AK-47", price: 2500, command: "ak47", image: "ak47", team: "T" },
      { name: "M4A1", price: 3100, command: "m4a1", image: "m4a1", team: "CT" },
      { name: "SG 552", price: 3500, command: "sg552", image: "sg552", team: "T" },
      { name: "AUG", price: 3500, command: "aug", image: "aug", team: "CT" },
      { name: "AWP", price: 4750, command: "awp", image: "awp" },
      { name: "G3SG1", price: 5000, command: "g3sg1", image: "g3sg1", team: "T" },
      { name: "SG 550", price: 4200, command: "sg550", image: "sg550", team: "CT" },
    ],
  },
  { key: 5, title: "Machine gun", entries: [{ name: "M249", price: 5750, command: "m249", image: "m249" }] },
  {
    key: 8,
    title: "Equipment",
    entries: [
      { name: "Kevlar", price: 650, command: "vest", image: "kevlar" },
      { name: "Kevlar + helmet", price: 1000, command: "vesthelm", image: "kevlar_helmet" },
      { name: "Flashbang", price: 200, command: "flash", image: "flashbang" },
      { name: "HE grenade", price: 300, command: "hegren", image: "hegrenade" },
      { name: "Smoke", price: 300, command: "sgren", image: "smokegrenade" },
      { name: "Night vision", price: 1250, command: "nvgs", image: "nightvision" },
      { name: "Defuse kit", price: 200, command: "defuser", image: "defuser", team: "CT" },
      { name: "Tactical shield", price: 2200, command: "shield", image: "shield", team: "CT", rule: "shield" },
    ],
  },
];

/** Keys 6 and 7 fill up on ammunition and close the screen, as in the game's own menu. */
export const AMMO_KEYS: Record<number, { name: string; command: string }> = {
  6: { name: "Primary ammo", command: "primammo" },
  7: { name: "Secondary ammo", command: "secammo" },
};

/** , and . buy one magazine each and leave the screen open, as the game's default keys do (KeyboardEvent.code). */
export const AMMO_SHORTCUTS: Record<string, { key: string; command: string }> = {
  Comma: { key: ",", command: "buyammo1" },
  Period: { key: ".", command: "buyammo2" },
};

export const imagePath = (image: string) => `cstrike/gfx/vgui/${image}.tga`;

export function buyMenu(team: BuyTeam, rules: BuyRules = DEFAULT_RULES): BuyGroup[] {
  return groups.map(({ key, title, entries }) => ({
    key,
    title,
    items: entries
      .filter((e) => (!e.team || e.team === team) && (!e.rule || rules[e.rule]))
      .map((e, i) => ({
        code: `${key}${i + 1}`,
        name: e.name,
        price: e.price,
        command: e.command,
        image: imagePath(e.image),
      })),
  }));
}

export function findItem(team: BuyTeam, code: string, rules: BuyRules = DEFAULT_RULES): BuyItem | undefined {
  return buyMenu(team, rules)
    .flatMap((g) => g.items)
    .find((i) => i.code === code);
}

/** The category with this key, if the buy screen has one. */
export function findGroup(team: BuyTeam, key: number, rules: BuyRules = DEFAULT_RULES): BuyGroup | undefined {
  return buyMenu(team, rules).find((g) => g.key === key);
}

/** Team skins in the order the game numbers them (joinclass 1–4; 5 picks one at random), with what each looks like. */
export const SKINS: Record<BuyTeam, { name: string; look: string; image: string }[]> = {
  T: [
    { name: "Phoenix Connexion", look: "Balaclava, camo trousers", image: imagePath("terror") },
    { name: "Elite Crew", look: "Sunglasses, green jacket", image: imagePath("leet") },
    { name: "Arctic Avengers", look: "Winter camouflage", image: imagePath("arctic") },
    { name: "Guerilla Warfare", look: "Red bandana, vest", image: imagePath("guerilla") },
  ],
  CT: [
    { name: "SEAL Team 6", look: "United States · woodland gear", image: imagePath("urban") },
    { name: "GSG-9", look: "Germany · green tactical", image: imagePath("gsg9") },
    { name: "SAS", look: "United Kingdom · gas mask", image: imagePath("sas") },
    { name: "GIGN", look: "France · dark blue", image: imagePath("gign") },
  ],
};

/** Every game image the in-game screens use, for the content manifest. */
export const SCREEN_IMAGES = [
  ...new Set([
    ...groups.flatMap((g) => g.entries.map((e) => imagePath(e.image))),
    ...SKINS.T.map((s) => s.image),
    ...SKINS.CT.map((s) => s.image),
  ]),
];
