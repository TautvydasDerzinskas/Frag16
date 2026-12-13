// The kill feed in the top right (design/hud-feed-notices.html, option A), ours on every server: a glass row per death
// with the killer, the game's own weapon picture, a bloody head for a headshot and the victim. Our kills are edged in
// gold, our death in red. On Zombie Plague servers infections are among the deaths. Pure: the screen draws the rows.
import type { TeamName } from "./messages";
import { isInfection } from "./zombie";

/** A death or an infection, as the kill feed shows it. */
export type Kill = { killer: number; victim: number; weapon: string; headshot: boolean; at: number };

/** How long the feed shows an entry, as the game's own feed does (hud_deathnotice_time). */
export const FEED_MS = 6000;
const FEED_LINES = 5;

/** The feed's entries still showing at `now`, oldest first. */
export const visibleKills = (kills: readonly Kill[], now: number): Kill[] =>
  kills.filter((k) => now - k.at < FEED_MS).slice(-FEED_LINES);

/** The weapon's name in the feed: the game's names are its entity names without "weapon_". */
const WEAPON_NAMES: Readonly<Record<string, string>> = {
  ak47: "AK-47",
  m4a1: "M4A1",
  awp: "AWP",
  deagle: "Deagle",
  usp: "USP",
  glock18: "Glock",
  p228: "P228",
  elite: "Elites",
  fiveseven: "Five-Seven",
  mp5navy: "MP5",
  tmp: "TMP",
  mac10: "MAC-10",
  ump45: "UMP",
  p90: "P90",
  m3: "M3",
  xm1014: "XM1014",
  famas: "FAMAS",
  galil: "Galil",
  sg552: "SG 552",
  aug: "AUG",
  scout: "Scout",
  g3sg1: "G3SG1",
  sg550: "SG 550",
  m249: "M249",
  knife: "Knife",
  grenade: "HE",
  worldspawn: "World",
  world: "World",
};
export const weaponName = (weapon: string): string => WEAPON_NAMES[weapon] ?? weapon.toUpperCase();

/** The game's picture for a weapon in its HUD list, as its own feed names it; "d_skull" when it has none. */
export const weaponPicture = (weapon: string): string => (/^\w{1,32}$/.test(weapon) ? `d_${weapon}` : "d_skull");

/** The colour a name wears: its team's, zombie or human on Zombie Plague, or red for a team kill. */
export type FeedTone = "T" | "CT" | "zombie" | "human" | "teamKill";

export type FeedRow = {
  key: string;
  /** Who killed them; null when no other player did (the world, a fall, the bomb, themselves). */
  killer: { index: number; tone: FeedTone | null } | null;
  victim: { index: number; tone: FeedTone | null };
  weapon: string;
  infection: boolean;
  headshot: boolean;
  /** Ours: a kill we made (gold), or our own death (red). */
  mine: "kill" | "death" | null;
};

/** How the feed shows one death, for the player `me` (their index, or null), by each player's team. */
export function feedRow(
  kill: Kill,
  me: number | null,
  teamOf: (index: number) => TeamName | undefined,
  zombie: boolean,
): FeedRow {
  const infection = isInfection(kill);
  const byPlayer = kill.killer > 0 && kill.killer !== kill.victim;
  const tone = (index: number): FeedTone | null => {
    const team = teamOf(index);
    if (team !== "T" && team !== "CT") return null;
    return zombie ? (team === "T" ? "zombie" : "human") : team;
  };
  // An infected victim has just turned, so their team says zombie already.
  const killerTone = infection
    ? "zombie"
    : !zombie && byPlayer && tone(kill.killer) !== null && teamOf(kill.killer) === teamOf(kill.victim)
      ? "teamKill"
      : tone(kill.killer);
  return {
    key: `${kill.at}:${kill.killer}:${kill.victim}`,
    killer: byPlayer ? { index: kill.killer, tone: killerTone } : null,
    victim: { index: kill.victim, tone: infection ? "human" : tone(kill.victim) },
    weapon: kill.weapon,
    infection,
    headshot: kill.headshot,
    mine: me === null ? null : byPlayer && kill.killer === me ? "kill" : kill.victim === me ? "death" : null,
  };
}
