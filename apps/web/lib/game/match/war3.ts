// War3FT (Warcraft 3: Frozen Throne for CS): its race, level, XP and items, read from the status line it sends, and
// the icon it shows when the ultimate is ready. The formats and English names are War3FT's own (war3ft.inl
// WC3_ShowBar, lang war3FT.txt): a line in another language doesn't parse, and the HUD shows it as plain text.

export type War3Item = {
  key: string;
  /** As the status line names it (Boots), and in full (Boots of Speed). */
  short: string;
  name: string;
  /** Charges, for the necklace, helm and rings. */
  charges?: number;
};
export type War3Status = {
  /** 1–9; 0 before the player picks a race. */
  race: number;
  level: number;
  xp: number;
  /** XP for the next level; null at the top level. */
  next: number | null;
  items: War3Item[];
};

/** By race id: full name, the short name War3FT uses from level 1, and the status icon of its ultimate. */
export const RACES: readonly { name: string; short: string; ultimate: string | null }[] = [
  { name: "No race", short: "No Race", ultimate: null },
  { name: "Undead Scourge", short: "Undead", ultimate: "dmg_rad" },
  { name: "Human Alliance", short: "Human", ultimate: "item_longjump" },
  { name: "Orcish Horde", short: "Orc", ultimate: "dmg_shock" },
  { name: "Night Elves of Kalimdor", short: "Night Elf", ultimate: "item_healthkit" },
  { name: "Blood Mage", short: "Blood Mage", ultimate: "dmg_heat" },
  { name: "Shadow Hunter", short: "Shadow Hunter", ultimate: "suit_full" },
  { name: "Warden", short: "Warden", ultimate: "cross" },
  { name: "Crypt Lord", short: "Crypt Lord", ultimate: "dmg_gas" },
  // The Chameleon borrows another race's ultimate, and its icon.
  { name: "Chameleon", short: "Chameleon", ultimate: null },
];

/** Status icons War3FT shows for a ready ultimate. */
export const ULTIMATE_ICONS: ReadonlySet<string> = new Set(RACES.flatMap((r) => (r.ultimate ? [r.ultimate] : [])));

/** Items by the short name the status line uses, with their full names. */
export const ITEMS: Readonly<Record<string, { key: string; name: string }>> = {
  Ankh: { key: "ankh", name: "Ankh of Reincarnation" },
  Boots: { key: "boots", name: "Boots of Speed" },
  Claw: { key: "claw", name: "Claws of Attack" },
  Cloak: { key: "cloak", name: "Cloak of Shadows" },
  Mask: { key: "mask", name: "Mask of Death" },
  Necklace: { key: "necklace", name: "Necklace of Immunity" },
  Orb: { key: "orb", name: "Orb of Frost" },
  Periapt: { key: "periapt", name: "Periapt of Health" },
  Tome: { key: "tome", name: "Tome of Experience" },
  Scroll: { key: "scroll", name: "Scroll of Respawning" },
  Protectant: { key: "protectant", name: "Mole Protectant" },
  Helm: { key: "helm", name: "Helm of Excellence" },
  Amulet: { key: "amulet", name: "Amulet of the Cat" },
  Sock: { key: "sock", name: "Sock of the Feather" },
  Gloves: { key: "gloves", name: "Flaming Gloves of Warmth" },
  Ring: { key: "ring", name: "Ring of Regeneration" },
  Chameleon: { key: "chameleon", name: "Chameleon" },
  Mole: { key: "mole", name: "Mole" },
};

const byName = (name: string, field: "name" | "short") => {
  const id = RACES.findIndex((r) => r[field] === name);
  return id > 0 ? id : null;
};

function parseItems(text: string): War3Item[] | null {
  if (!text) return [];
  const items: War3Item[] = [];
  for (const part of text.split(" and ")) {
    const m = part.match(/^(.+?)(?:\[(\d+)\])?$/);
    const short = m?.[1] ?? "";
    const item = ITEMS[short];
    if (!item) return null;
    items.push(m![2] === undefined ? { ...item, short } : { ...item, short, charges: Number(m![2]) });
  }
  return items;
}

/** War3FT's status line as data, or null when the line is something else (CS's target ID, another plugin). */
export function parseWar3(text: string): War3Status | null {
  const noRace = text.match(/^No Race (.*)$/);
  if (noRace) {
    const items = parseItems(noRace[1]!.trim());
    return items ? { race: 0, level: 0, xp: 0, next: null, items } : null;
  }
  // From level 1 the line names the race by its short name and gives the level; at the top level there's no next.
  const levelled = text.match(/^(.+?) Level: (\d+) {3}XP: (\d+)(?:\/(\d+))? (.*)$/);
  if (levelled) {
    const race = byName(levelled[1]!, "short");
    const items = parseItems(levelled[5]!.trim());
    if (race !== null && items) {
      return {
        race,
        level: Number(levelled[2]),
        xp: Number(levelled[3]),
        next: levelled[4] === undefined ? null : Number(levelled[4]),
        items,
      };
    }
  }
  // Level 0 uses the full race name.
  const fresh = text.match(/^(.+?) {2}XP: (\d+)\/(\d+) (.*)$/);
  if (fresh) {
    const race = byName(fresh[1]!, "name");
    const items = parseItems(fresh[4]!.trim());
    if (race !== null && items) return { race, level: 0, xp: Number(fresh[2]), next: Number(fresh[3]), items };
  }
  return null;
}

/** A dead player's own level and XP, from War3FT's line for them; the race isn't in it. */
export type War3Xp = Pick<War3Status, "level" | "xp" | "next">;

/**
 * War3FT's line for a dead player about themselves (war3ft.inl WC3_ShowBar, which uses the status line while they
 * live): "Level: 3   XP: 420/600", "XP: 40/150" at level 0, and no next level at the top. Null for any other text.
 */
export function parseWar3Xp(text: string): War3Xp | null {
  const m = text.trim().match(/^(?:Level: (\d+) {3})?XP: (\d+)(?:\/(\d+))?$/);
  if (!m) return null;
  return {
    level: m[1] === undefined ? 0 : Number(m[1]),
    xp: Number(m[2]),
    next: m[3] === undefined ? null : Number(m[3]),
  };
}

/**
 * War3FT's note on the player a dead player watches (war3ft.inl WC3_ShowSpecInfo), as data: race (short name), level,
 * XP, items ("Item: Claw and Ring x2"), health and armour, a line each. Null for any other HUD text.
 */
export function parseWar3Spec(text: string): War3Status | null {
  const [head = "", ...rest] = text.split("\n");
  const levelled = head.match(/^(.+?) Level: (\d+) {3}XP: (\d+)(?:\/(\d+))?$/);
  const fresh = levelled ? null : head.match(/^(.+?) {2}XP: (\d+)\/(\d+)$/);
  const name = levelled?.[1] ?? fresh?.[1];
  if (name === undefined) return null;
  const race = name === RACES[0]!.short ? 0 : (byName(name, "short") ?? byName(name, "name"));
  if (race === null) return null;
  // The rest must be War3FT's own lines, or this is some other plugin's text that happens to start alike.
  let items: War3Item[] = [];
  for (const line of rest) {
    const listed = line.match(/^Item: (.+)$/);
    if (listed) {
      const parsed = parseSpecItems(listed[1]!);
      if (!parsed) return null;
      items = parsed;
    } else if (!/^(Current Health|Armor): \d+$/.test(line)) return null;
  }
  return levelled
    ? {
        race,
        level: Number(levelled[2]),
        xp: Number(levelled[3]),
        next: levelled[4] === undefined ? null : Number(levelled[4]),
        items,
      }
    : { race, level: 0, xp: Number(fresh![2]), next: Number(fresh![3]), items };
}

function parseSpecItems(text: string): War3Item[] | null {
  const items: War3Item[] = [];
  for (const part of text.split(" and ")) {
    const m = part.match(/^(.+?)(?: x(\d+))?$/);
    const short = m?.[1] ?? "";
    const item = ITEMS[short];
    if (!item) return null;
    items.push(m![2] === undefined ? { ...item, short } : { ...item, short, charges: Number(m![2]) });
  }
  return items;
}

/** XP War3FT gave or took, from its chat line, for the HUD's pop-up beside the panel. */
export type War3Award = {
  /** Negative when taken (a team kill, a dropped bomb). */
  xp: number;
  /** Why, in a word or two: "Kill", "Headshot", "Round won". */
  reason: string;
};

/** War3FT's reasons (XP.inl, items.inl, admin.inl), the way its lines end, in the HUD's few words. */
const AWARD_REASONS: Readonly<Record<string, string>> = {
  "killing the enemy": "Kill",
  "getting a headshot": "Headshot",
  "a kill assist": "Assist",
  "killing the hostage rescuer": "Rescuer killed",
  "killing the bomb defuser": "Defuser killed",
  "killing the bomb planter": "Planter killed",
  "killing the bomb carrier": "Carrier killed",
  "killing the VIP": "VIP killed",
  "starting to defuse the bomb": "Defusing",
  "defusing the bomb": "Bomb defused",
  "starting to plant the bomb": "Planting",
  "planting the bomb": "Bomb planted",
  "spawning with the bomb": "Bomb carrier",
  "picking up the bomb": "Bomb picked up",
  "dropping the bomb": "Bomb dropped",
  "starting to rescue a hostage": "Hostage led",
  "rescuing a hostage": "Hostage rescued",
  "killing a hostage": "Hostage killed",
  "spawning as the VIP": "VIP",
  "escaping as the VIP": "VIP escaped",
  "killing a teammate": "Team kill",
  "winning the round": "Round won",
};

const chatBody = (text: string) => text.trim().match(/^\* \[(?:WAR3FT|WC3)\] (.+)$/)?.[1];

export type War3Alert = { kind: "revive"; by: string } | { kind: "health"; hp: number } | { kind: "ready" };

/** Phoenix and bonus health are chat messages. The ultimate comes as a separate HUD message. */
export function war3ChatAlert(text: string): War3Alert | null {
  const body = chatBody(text);
  if (!body) return null;
  const revive = body.match(/^(.+) has revived you[.!]?$/);
  if (revive) return { kind: "revive", by: revive[1]! };
  const bonus = body.match(/^You (?:will be|have been) given (?:an additional )?(\d+) health(?: points?)?[.!]?$/);
  return bonus ? { kind: "health", hp: Number(bonus[1]) } : null;
}

/**
 * War3FT's chat line about XP the player got or lost: "* [WAR3FT] You have been awarded 25 XP for killing the enemy"
 * (or "* [WC3]" with fewer races), the round's win, a tome, an admin's gift. Null for any other line.
 */
export function parseWar3Award(text: string): War3Award | null {
  const body = chatBody(text);
  if (!body) return null;
  const earned = body.match(/^You (?:have been awarded|have gained|have lost|recieved|received) (\d+) XP for (.+?)!?$/);
  if (earned) {
    const phrase = earned[2]!;
    const reason = AWARD_REASONS[phrase] ?? phrase.charAt(0).toUpperCase() + phrase.slice(1);
    return { xp: Number(earned[1]) * (body.startsWith("You have lost") ? -1 : 1), reason };
  }
  const tome = body.match(/^You just gained (\d+) experience from purchasing a tome$/);
  if (tome) return { xp: Number(tome[1]), reason: "Tome" };
  const gift = body.match(/^The admin (?:just awarded|gave) you (\d+) experience\.?$/);
  if (gift) return { xp: Number(gift[1]), reason: "From an admin" };
  return null;
}

/** War3FT's centre text when the player reaches a new level (lang YOU_GAINED_A_LEVEL). */
export const isWar3LevelUp = (text: string): boolean => text.trim() === "You gained a Level";

/**
 * War3FT's race info (war3ft.inl WC3_ShowRaceInfo), which it shows in the middle of the screen at every spawn and for
 * /level: the race's full name, "Level 3", then a line for each skill ("Devotion Aura Level 2", "Ultimate: Chain
 * Lightning"). Without a race it says "You need to select a race first!".
 */
export function isWar3RaceInfo(text: string): boolean {
  const [head = "", level, ...skills] = text.trim().split("\n");
  if (level === undefined) return head === "You need to select a race first!";
  return byName(head, "name") !== null && /^Level \d+$/.test(level) && skills.every((line) => line.trim() !== "");
}

/**
 * What the panel says beside its XP count about XP just gained or lost, or a level gained (design/hud-feed-notices.html,
 * option C): the sum, then why. A level gained says so alone: every War3FT level brings a skill point.
 */
export type XpNote = { tone: "gain" | "lost" | "level"; parts: readonly string[] };

export function xpNote(gain: { xp: number; reasons: readonly string[]; levelUp: boolean }, level: number): XpNote {
  if (gain.levelUp) return { tone: "level", parts: [`Level ${level}`, "new skill point"] };
  const sum = `${gain.xp < 0 ? "−" : "+"}${Math.abs(gain.xp).toLocaleString("en-US")} XP`;
  return { tone: gain.xp < 0 ? "lost" : "gain", parts: [sum, ...gain.reasons] };
}

/**
 * The same XP as a cut-in on the panel's face (War3Hud XpCut): a TV in the ring that shows, between bursts of static,
 * the sum or the new level large with a word under it, then why, a few lines at most.
 */
export type XpScenes = {
  tone: XpNote["tone"];
  first: { big: string; small: string };
  why: readonly string[];
};

/** Lines the ring has room for; more reasons end in "+N more". */
export const XP_WHY_LINES = 3;

export function xpScenes(gain: { xp: number; reasons: readonly string[]; levelUp: boolean }, level: number): XpScenes {
  if (gain.levelUp)
    return { tone: "level", first: { big: String(level), small: "Level up" }, why: ["New skill", "point"] };
  const big = `${gain.xp < 0 ? "−" : "+"}${Math.abs(gain.xp).toLocaleString("en-US")}`;
  const why =
    gain.reasons.length > XP_WHY_LINES
      ? [...gain.reasons.slice(0, XP_WHY_LINES - 1), `+${gain.reasons.length - XP_WHY_LINES + 1} more`]
      : gain.reasons;
  return { tone: gain.xp < 0 ? "lost" : "gain", first: { big, small: "XP" }, why };
}

/** The XP count part way (`progress`, 0 to 1) from one value to the next: quick at first, then settling. */
export const countUp = (from: number, to: number, progress: number): number =>
  Math.round(from + (to - from) * (1 - (1 - Math.min(1, Math.max(0, progress))) ** 3));
