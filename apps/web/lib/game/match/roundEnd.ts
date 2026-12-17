// The end of a round in our HUD (design/hud-round-stats.html, option B): who won and why, from the game's centre
// message, and StatsX's round awards and team numbers, from its HUD text. Pure, so every line is tested.
import type { SplatSpec } from "./blood";
import type { TeamName } from "./messages";

export type RoundWinner = Extract<TeamName, "T" | "CT"> | null;
/**
 * Who won, and how when it wasn't by elimination; no winner for a draw or the game starting (`commencing`). `bomb` is
 * how the bomb's part ended, when that ended the round.
 */
export type RoundResult = {
  winner: RoundWinner;
  title: string;
  reason: string | null;
  bomb?: "exploded" | "defused";
  commencing?: true;
};

/** The game's centre messages that end a round (ReGameDLL's CHalfLifeMultiplay round-end checks), by token. */
const RESULTS: Record<string, RoundResult> = {
  terrorists_win: { winner: "T", title: "Terrorists win", reason: null },
  cts_win: { winner: "CT", title: "Counter-Terrorists win", reason: null },
  round_draw: { winner: null, title: "Round draw", reason: null },
  game_commencing: { winner: null, title: "Game commencing", reason: null, commencing: true },
  target_bombed: { winner: "T", title: "Terrorists win", reason: "Target bombed", bomb: "exploded" },
  bomb_defused: { winner: "CT", title: "Counter-Terrorists win", reason: "Bomb defused", bomb: "defused" },
  target_saved: { winner: "CT", title: "Counter-Terrorists win", reason: "Target saved" },
  hostages_not_rescued: { winner: "T", title: "Terrorists win", reason: "Hostages not rescued" },
  all_hostages_rescued: { winner: "CT", title: "Counter-Terrorists win", reason: "Hostages rescued" },
  vip_escaped: { winner: "CT", title: "Counter-Terrorists win", reason: "VIP escaped" },
  vip_assassinated: { winner: "T", title: "Terrorists win", reason: "VIP assassinated" },
  vip_not_escaped: { winner: "T", title: "Terrorists win", reason: "VIP didn't escape" },
  terrorists_escaped: { winner: "T", title: "Terrorists win", reason: "Terrorists escaped" },
  cts_preventescape: { winner: "CT", title: "Counter-Terrorists win", reason: "Escape prevented" },
  escaping_terrorists_neutralized: { winner: "CT", title: "Counter-Terrorists win", reason: "Escapees stopped" },
  terrorists_not_escaped: { winner: "CT", title: "Counter-Terrorists win", reason: "Terrorists didn't escape" },
};

/** The round's result for a centre message's token ("#Terrorists_Win"); null for any other message. */
export function roundResult(token: string): RoundResult | null {
  return token.startsWith("#") ? (RESULTS[token.slice(1).toLowerCase()] ?? null) : null;
}

export type RoundAward = { name: string; kills?: number; headshots?: number; hits?: number; damage?: number };
export type TeamNumbers = { score: number; efficiency: number; accuracy: number };
export type RoundStats = {
  best: RoundAward | null;
  damage: RoundAward | null;
  teams: { T: TeamNumbers; CT: TeamNumbers } | null;
  total: { kills: number; headshots: number; hits: number; shots: number } | null;
};

// Xash can replace each percent sign in HUD text with a dot ("62.00. eff."). Keep the suffix out of the number.
const PERCENT = "(\\d+(?:\\.\\d+)?)[%.]";
const RATES = `${PERCENT} eff\\. / ${PERCENT} acc\\.`;
const BEST = new RegExp(`^Best score: (.+)\\n(\\d+) kill\\(s\\) / (\\d+) hs -- ${RATES}$`, "m");
const DAMAGE = new RegExp(`^Most damage done by: (.+)\\n(\\d+) hit\\(s\\) / (\\d+) dmg -- ${RATES}$`, "m");
const TEAMS = new RegExp(`^TERRORIST (\\d+) / ${RATES}\\nCT (\\d+) / ${RATES}$`, "m");
const TOTAL = /^Total: (\d+) kill\(s\) \/ (\d+) hs -- (\d+) Hits \/ (\d+) shot\(s\)$/m;

const team = (score: string, efficiency: string, accuracy: string): TeamNumbers => ({
  score: Number(score),
  efficiency: Number(efficiency),
  accuracy: Number(accuracy),
});

/**
 * StatsX's round-end block (statsx.sma format_roundend_hudstats, in its English words): the most damage, the best
 * score, the teams and the round's totals, each part optional as the server turns them on. Null for other text.
 */
export function parseRoundStats(raw: string): RoundStats | null {
  const text = raw.replace(/\r/g, "");
  const best = text.match(BEST);
  const damage = text.match(DAMAGE);
  const teams = text.match(TEAMS);
  const total = text.match(TOTAL);
  if (!best && !damage && !teams && !total) return null;
  return {
    best: best ? { name: best[1]!, kills: Number(best[2]), headshots: Number(best[3]) } : null,
    damage: damage ? { name: damage[1]!, hits: Number(damage[2]), damage: Number(damage[3]) } : null,
    teams: teams ? { T: team(teams[1]!, teams[2]!, teams[3]!), CT: team(teams[4]!, teams[5]!, teams[6]!) } : null,
    total: total
      ? { kills: Number(total[1]), headshots: Number(total[2]), hits: Number(total[3]), shots: Number(total[4]) }
      : null,
  };
}

/** How long the round's end shows: the five seconds before the next round, and the start of its freeze time. */
export const ROUND_END_MS = 9000;
/** The result and StatsX's block arrive a moment apart; within this they belong to the same round. */
export const ROUND_END_JOIN_MS = 3000;

/**
 * The blood behind each award's icon (BloodSplat), the same every round: drawn on a large box and shown small, since
 * a fleck's size doesn't shrink with the splatter. The box holds every fleck.
 */
export const AWARD_SPLATS = {
  best: { seed: 7310, size: 30, flecks: 11, drips: 2, dripMax: 26, width: 160, height: 160 },
  damage: { seed: 2903, size: 32, flecks: 13, drips: 1, dripMax: 22, width: 160, height: 160 },
} satisfies Record<string, SplatSpec>;
