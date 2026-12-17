// Grid uses the server's places so a tied race follows the first player to reach the level.
import { MAX_PLAYERS } from "../engine/players";
import { type GunGame, ladderWeapon } from "./gungame";
import type { Row } from "./scoreboard";

export const GG_SCORE_BASE = 104;
export const isGunGameScore = (index: number) => index > GG_SCORE_BASE && index <= GG_SCORE_BASE + MAX_PLAYERS;

type Standing = { level: number; weapon: number; place: number };
export type GunGameRoster = Readonly<Partial<Record<number, Standing>>>;

/** StatusValue 105–136. Three five-bit fields, high to low. Zero removes a player. */
export function applyGunGameScore(roster: GunGameRoster, index: number, value: number): GunGameRoster {
  const player = index - GG_SCORE_BASE;
  const before = roster[player];
  if (!value) {
    if (!before) return roster;
    const next = { ...roster };
    delete next[player];
    return next;
  }
  const level = value >> 10;
  const weapon = (value >> 5) & 31;
  const place = (value & 31) + 1;
  if (level < 1 || level > 31 || !ladderWeapon(weapon)) return roster;
  if (before?.level === level && before.weapon === weapon && before.place === place) return roster;
  return { ...roster, [player]: { level, weapon, place } };
}

/** Older plugins tell us only our own card and the leader's level. Leave unknown places blank. */
export function raceRows(players: Row[], roster: GunGameRoster, game: GunGame) {
  const legacy = Object.keys(roster).length === 0;
  const unranked = MAX_PLAYERS + 1;
  return players
    .map((row) => {
      const score = roster[row.index];
      const leads = legacy && game.leader === row.index;
      const level = score?.level ?? (row.me ? game.level : leads ? game.leaderLevel : 0);
      const weapon = score?.weapon ?? (row.me ? game.weapon : 0);
      const place = score?.place ?? (leads ? 1 : null);
      return { row, level, weapon: ladderWeapon(weapon)?.name, place };
    })
    .sort((a, b) => (a.place ?? unranked) - (b.place ?? unranked) || b.level - a.level || a.row.index - b.row.index);
}
