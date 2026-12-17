// The Ultimate Sounds plugin's announcements (apps/server/native/plugins/ultimate_sounds.sma), read from its HUD
// text so our HUD can show them in its own style (design/hud-radio-streaks.html, option C): kill streaks, headshots,
// knife kills, the last player standing and a 1 vs 1. Its sounds stay as they are. Pure, so every line is tested.
import type { SplatSpec } from "./blood";

/** The ten streak levels, at 2 to 11 kills in a row, as the plugin words them. */
export const STREAKS = [
  "Multi-Kill!",
  "Mega-Kill!",
  "Ultra-Kill!",
  "Monster-Kill!",
  "Killing Spree!",
  "Wicked Sick!",
  "Rampage!",
  "Ludacriss-Kill",
  "Godlike!",
  "Holy Shit!",
] as const;

export type Announcement =
  /** Ultimate Sounds reminds the player of their current run on spawn. */
  | { kind: "roundStreak"; kills: number }
  /** `tier` 1–10, as STREAKS. */
  | { kind: "streak"; tier: number; who: string }
  /** Only the shooter is told. */
  | { kind: "headshot"; victim: string }
  | { kind: "knife"; killer: string; victim: string; line: string }
  /** The players left on each side, the last one's name and health (when the server sends it), and its line. */
  | { kind: "last"; t: number; ct: number; who: string; hp: number | null; line: string }
  | { kind: "duel"; ct: string; t: string; ctHp: number | null; tHp: number | null }
  /** Not the plugin's: the game's own "The bomb has been planted!", shown in the same band. */
  | { kind: "bomb" };

/** Each streak level's colour, climbing from white through gold and red to violet; the top two shimmer gold. */
export const STREAK_COLOURS = [
  "#ffffff",
  "#fff0a0",
  "#ffd34a",
  "#ffab3d",
  "#ff7a33",
  "#ff4b3b",
  "#ff3d7a",
  "#d65cff",
  "#ffd23f",
  "#ffe27a",
] as const;
/** From this level up a streak lands on blood; from SHINE_TIER it shimmers and the screen's edge flashes red. */
export const BLOOD_TIER = 4;
export const SHINE_TIER = 9;

/** How long an announcement shows: the plugin keeps its text six seconds, ours goes sooner, out of the way of play. */
export const ANNOUNCE_MS = 3000;

/** KILL_STREAK comes through print_chat, separately from the named HUD announcements. */
export function roundStreak(text: string): Announcement | null {
  const match = text.trim().match(/^You're on a streak of ([1-9]\d*)!$/);
  return match ? { kind: "roundStreak", kills: Number(match[1]) } : null;
}

/**
 * The splatter under a streak: bigger, with more flecks and, from Rampage up, drips, the longer the streak. Its box
 * holds every fleck, since the HUD fades the blood with a mask and a mask clips whatever lies outside the box.
 */
export const streakSplat = (tier: number): SplatSpec => ({
  seed: 1000 + tier * 77,
  size: 18 + tier * 3.2,
  flecks: 6 + Math.round(tier * 1.6),
  drips: tier >= 7 ? tier - 5 : 0,
  dripMax: 22,
  width: 400,
  height: 200,
});
export const HEADSHOT_SPLAT: SplatSpec = {
  seed: 4242,
  size: 34,
  flecks: 18,
  drips: 0,
  dripMax: 0,
  width: 220,
  height: 120,
};

/** Its knife lines (ultimate_sounds.txt KNIFE_MSG_1–5): killer, then victim. */
const KNIFE = [
  /^(.+) caught (.+) by surprise!$/,
  /^(.+) got the drop on (.+)!$/,
  /^(.+) outplayed (.+)!$/,
  /^(.+) slipped past (.+)!$/,
  /^(.+) beat (.+) up close!$/,
];

/** Its last-player lines (HP_MSG_1–5, NOHP_MSG_1–5), after "3 T vs 1 CT | ": the name, and the health if sent. */
const LAST = [
  /^(.+?) stands alone(?: with (\d+) HP)?$/,
  /^It's up to (.+?)(?: with (\d+) HP)?$/,
  /^All eyes on (.+?)(?: with (\d+) HP)?$/,
  /^Last chance for (.+?)(?: with (\d+) HP)?$/,
  /^Can (.+) pull it off\?$/,
  /^(.+) has (\d+) HP left$/,
];

const hp = (raw: string | undefined) => (raw === undefined ? null : Number(raw));

/** An announcement in Ultimate Sounds' words; null for any other HUD text, which the game shows as before. */
export function parseAnnouncement(raw: string): Announcement | null {
  const text = raw.replace(/\r/g, "").trim();
  const streak = text.match(/^(.+): (.+)$/);
  if (streak) {
    const tier = STREAKS.indexOf(streak[2] as (typeof STREAKS)[number]) + 1;
    if (tier > 0) return { kind: "streak", tier, who: streak[1]! };
  }
  const headshot = text.match(/^::HEADSHOT::\nYou Owned (.+) !!$/);
  if (headshot) return { kind: "headshot", victim: headshot[1]! };
  for (const pattern of KNIFE) {
    const m = text.match(pattern);
    if (m) return { kind: "knife", killer: m[1]!, victim: m[2]!, line: text };
  }
  const last = text.match(/^(\d+) T vs (\d+) CT \| (.+)$/);
  if (last) {
    for (const pattern of LAST) {
      const m = last[3]!.match(pattern);
      if (m) return { kind: "last", t: Number(last[1]), ct: Number(last[2]), who: m[1]!, hp: hp(m[2]), line: last[3]! };
    }
    return null;
  }
  // The last two: the Counter-Terrorist first, with health when the server sends it.
  const duel =
    text.match(/^([^\n]+?) \((\d+) hp\) vs\. ([^\n]+?) \((\d+) hp\)$/) ?? text.match(/^([^\n]+?) vs\. ([^\n]+)$/);
  if (duel) {
    return duel.length === 5
      ? { kind: "duel", ct: duel[1]!, ctHp: Number(duel[2]), t: duel[3]!, tHp: Number(duel[4]) }
      : { kind: "duel", ct: duel[1]!, ctHp: null, t: duel[2]!, tHp: null };
  }
  return null;
}

/** A run of an announcement's line: a player's name (coloured by team), a health figure, or plain words. */
export type LinePart = { text: string; name?: string; hp?: boolean };

/** Marks the players' names and any "42 HP" in a line, longest names first so one inside another isn't split. */
export function markLine(text: string, names: readonly string[]): LinePart[] {
  const escaped = [...new Set(names)]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(${[...escaped, "\\d+ HP"].join("|")})`, "g");
  return text
    .split(pattern)
    .filter((part) => part !== "")
    .map((part) => {
      if (names.includes(part)) return { text: part, name: part };
      if (/^\d+ HP$/.test(part)) return { text: part, hp: true };
      return { text: part };
    });
}
