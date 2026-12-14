// The radar as a small TV between rounds (design/radar-extras.html, 4A): from a moment after a round ends until the
// next one's freeze time is over, it shows the result, the next round and the score, and a luck roulette of three
// reels for the round ahead. The game waits 5 seconds after a round, then freezes the next for mp_freezetime (6 by
// default): the roulette needs about 7 of those 11, so with no freeze time the TV goes off before it spins. The roulette is a game: its forecast is chance, seeded with the server, map, round and
// team, so every teammate's radar lands on the same one with nothing sent between them (4b, option 1). Pure, so it is
// unit tested.
import type { RoundResult } from "./roundEnd";
import type { RoundEnd } from "./state";

export type Luck = "lucky" | "even" | "unlucky";
export type ReelSymbol = "clover" | "dice" | "skull";
export type Reels = readonly [ReelSymbol, ReelSymbol, ReelSymbol];
export type Team = "T" | "CT";

/** What a forecast is seeded with: the same for every teammate on the server. */
export type ForecastSeed = { server: string; map: string; round: number; team: Team };

/** FNV-1a: a small, even hash of the seed's text. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

const seedOf = ({ server, map, round, team }: ForecastSeed) =>
  hash(`${server}\n${map.toLowerCase()}\n${round}\n${team}`);

/** In a hundred: this many lucky rounds, and this many more even ones; the rest unlucky. */
const LUCKY = 36;
const EVEN = 28;

/** The round's forecast for a team. */
export function forecast(seed: ForecastSeed): Luck {
  const roll = seedOf(seed) % 100;
  return roll < LUCKY ? "lucky" : roll < LUCKY + EVEN ? "even" : "unlucky";
}

/** Two clovers or more: lucky; two skulls or more: unlucky; otherwise even. */
export function luckOf(reels: Reels): Luck {
  const count = (s: ReelSymbol) => reels.filter((r) => r === s).length;
  return count("clover") >= 2 ? "lucky" : count("skull") >= 2 ? "unlucky" : "even";
}

const LANDINGS: Record<Luck, readonly Reels[]> = {
  lucky: [
    ["clover", "clover", "clover"],
    ["clover", "clover", "dice"],
    ["clover", "dice", "clover"],
    ["dice", "clover", "clover"],
    ["clover", "skull", "clover"],
  ],
  even: [
    ["clover", "dice", "skull"],
    ["skull", "clover", "dice"],
    ["dice", "skull", "clover"],
    ["dice", "dice", "dice"],
    ["dice", "clover", "dice"],
    ["skull", "dice", "dice"],
  ],
  unlucky: [
    ["skull", "skull", "skull"],
    ["skull", "skull", "dice"],
    ["skull", "dice", "skull"],
    ["dice", "skull", "skull"],
    ["skull", "clover", "skull"],
  ],
};

/** Where the reels stop for the round's forecast: one of the forecast's landings, picked by the same seed. */
export function reelsFor(seed: ForecastSeed): Reels {
  const choices = LANDINGS[forecast(seed)];
  return choices[(seedOf(seed) >>> 8) % choices.length]!;
}

/** What the round's result says of its forecast; nothing for an even one, or a draw. */
export type Verdict = "called" | "beat" | "ran-out";

export function verdict(luck: Luck, winner: RoundResult["winner"], team: Team): Verdict | null {
  if (luck === "even" || winner === null) return null;
  const won = winner === team;
  if (luck === "lucky") return won ? "called" : "ran-out";
  return won ? "beat" : "called";
}

export const VERDICT_WORDS: Record<Verdict, string> = {
  called: "Called it",
  beat: "Beat the odds",
  "ran-out": "Luck ran out",
};

export const LUCK_WORDS: Record<Luck, string> = { lucky: "Lucky round", even: "Even odds", unlucky: "Unlucky" };

/** The TV's scenes, one after another from the round's end. */
export type TvScene = "result" | "next" | "spin" | "luck";

/**
 * When each scene starts, in ms after the round's end. The TV waits a moment first, for the round's last moment on
 * the radar (the bomb's blast blooms for 2.2 s); the reels stop by the luck's start (RadarTv.module.scss), and the
 * luck stays until the TV goes off.
 */
export const TV_TIMES: Readonly<Record<TvScene, number>> = { result: 2200, next: 3800, spin: 5200, luck: 7000 };
/** However the next round starts, the TV goes off this long after the round's end. */
export const TV_MAX_MS = 25_000;
/** A round clock longer than this is a round's, not a freeze time's: the round is on, and the TV goes off. */
export const FREEZE_MAX_MS = 30_000;

/** The scene at `since` ms after the round's end, or none before the first. Without the roulette, it ends on next. */
export function tvScene(since: number, roulette: boolean): TvScene | null {
  if (since < TV_TIMES.result || since >= TV_MAX_MS) return null;
  if (since < TV_TIMES.next) return "result";
  if (since < TV_TIMES.spin || !roulette) return "next";
  return since < TV_TIMES.luck ? "spin" : "luck";
}

/** Whether a round's end gets the TV: one with a result, but not the game starting. */
export function tvFor(result: RoundResult | null): result is RoundResult {
  return result !== null && !result.commencing;
}

/** The TV's scene for the last round's end at `now`: none once the next round is on, or for a round's end without it. */
export function tvSceneOf(end: RoundEnd | null, now: number, roulette: boolean): TvScene | null {
  if (!end || end.live !== undefined || !tvFor(end.result)) return null;
  return tvScene(now - end.at, roulette);
}

/** The next time after `since` (ms after the round's end) that the TV changes, or none once it's off for good. */
export function tvNextChange(since: number): number | null {
  return [...Object.values(TV_TIMES), TV_MAX_MS].find((t) => t > since) ?? null;
}

/**
 * The round the score says is next. CS 1.6 sends no round number; a draw scores nobody, so after one this is a round
 * behind, and the forecast repeats.
 */
export function nextRound(teams: Readonly<Record<Team, number>>): number {
  return teams.T + teams.CT + 1;
}
