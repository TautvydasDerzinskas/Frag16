// Frag16 Server's frag16_war3_scores.inc sends the public part of War3FT's status for each player.
// The player's own status line and the spectator's notes also have private XP and items. Keep those separate.
import { MAX_PLAYERS } from "../engine/players";
import { RACES, type War3Status } from "./war3";

export type Hero = Pick<War3Status, "race" | "level">;
export type War3Roster = Readonly<Partial<Record<number, Hero>>>;

export const WAR3_SCORE_BASE = 64;
export const isWar3Score = (index: number) => index > WAR3_SCORE_BASE && index <= WAR3_SCORE_BASE + MAX_PLAYERS;

/** Slots 65–96 hold race × 16 + level. Zero is a player choosing a race, -1 an empty slot. */
export function applyWar3Score(roster: War3Roster | null, index: number, value: number): War3Roster | null {
  const player = index - WAR3_SCORE_BASE;
  const previous = roster?.[player];
  if (value === -1) {
    if (!previous) return roster;
    const next = { ...roster };
    delete next[player];
    return next;
  }
  const race = value >> 4;
  const level = value & 15;
  if (race < 0 || race >= RACES.length || level > 10 || (race === 0 && level !== 0)) return roster;
  if (previous?.race === race && previous.level === level) return roster;
  return { ...roster, [player]: { race, level } };
}

/** Older servers tell us only our own current race. Spectator notes can outlive a slot's occupant. */
export function scoreboardHeroes(
  roster: War3Roster | null,
  own: Hero | null,
  me: number | undefined,
): War3Roster | null {
  if (roster || !own) return roster;
  return me ? { [me]: { race: own.race, level: own.level } } : {};
}
