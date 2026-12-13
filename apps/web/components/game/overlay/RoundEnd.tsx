"use client";

// The end of a round under the clock (design/hud-round-stats.html, option B): who won as a tag in the winners'
// colour, StatsX's two awards as chips on blood, and the teams' efficiency and accuracy in a line. In the band
// under the clock (Hud.tsx), below any announcement; gone as the next round's freeze time gets going.
import type { PlayerSource } from "@/lib/game/engine/players";
import { AWARD_SPLATS, type RoundAward, ROUND_END_MS, type RoundStats } from "@/lib/game/match/roundEnd";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { BloodSplat } from "./BloodSplat";
import css from "./Overlay.module.scss";
import { type TeamOf, teamClass, useTeamOf } from "./teams";
import { useShowing } from "./useShowing";

const svg = { viewBox: "0 0 24 24", "aria-hidden": true, focusable: false } as const;

/** The round's best score: a bone skull with a run of blood down its brow. */
const Skull = () => (
  <svg {...svg} className={css.awardGlyph}>
    <path
      fill="#f1e9d6"
      d="M12 2.6c-4.6 0-7.9 3.1-7.9 7.5 0 2.6 1.2 4.4 3 5.5v2.5c0 .9.7 1.6 1.6 1.6h.9v-2h1.6v2h1.6v-2h1.6v2h.9c.9 0 1.6-.7 1.6-1.6v-2.5c1.8-1.1 3-2.9 3-5.5 0-4.4-3.3-7.5-7.9-7.5z"
    />
    <circle cx="8.9" cy="10.6" r="2.1" fill="#2a0306" />
    <circle cx="15.1" cy="10.6" r="2.1" fill="#2a0306" />
    <path d="M12 12.9l-1.2 2.1h2.4z" fill="#2a0306" />
    <path d="M13.6 2.9v3.4" stroke="#b3121a" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="13.6" cy="7" r="1.05" fill="#b3121a" />
  </svg>
);

/** The round's most damage: a fat drop of blood, lit from the top left. */
const Drop = () => (
  <svg {...svg} className={css.awardGlyph}>
    <defs>
      <linearGradient id="award-drop" x1="0" y1="0" x2="0.4" y2="1">
        <stop offset="0" stopColor="#ef3a3f" />
        <stop offset="1" stopColor="#6e0409" />
      </linearGradient>
    </defs>
    <path
      fill="url(#award-drop)"
      stroke="#ffe0d8"
      strokeOpacity="0.6"
      strokeWidth="0.9"
      d="M12 2.5c2.9 4.3 6.2 8 6.2 11.7a6.2 6.2 0 0 1-12.4 0C5.8 10.5 9.1 6.8 12 2.5z"
    />
    <path
      fill="none"
      stroke="#ffd9d2"
      strokeOpacity="0.75"
      strokeWidth="1.2"
      strokeLinecap="round"
      d="M9.2 12.8c-.3 1.4.1 2.8 1.2 3.7"
    />
  </svg>
);

function Award({ kind, award, teamOf }: { kind: "best" | "damage"; award: RoundAward; teamOf: TeamOf }) {
  return (
    <span className={css.award}>
      <span className={css.awardIcon}>
        <BloodSplat className={css.awardBlood} spec={AWARD_SPLATS[kind]} shown={64} />
        {kind === "best" ? <Skull /> : <Drop />}
      </span>
      <span>
        <span className={css.awardLabel}>{kind === "best" ? "Best score" : "Most damage"}</span>
        <span className={`${css.awardName} ${teamClass(teamOf(award.name)) ?? ""}`}>{award.name}</span>
      </span>
      <span className={css.awardStat}>
        {kind === "best" ? (
          <>
            <b>{award.kills}</b> {award.kills === 1 ? "kill" : "kills"} · <b>{award.headshots}</b> HS
          </>
        ) : (
          <>
            <b>{award.damage}</b> dmg · <b>{award.hits}</b> {award.hits === 1 ? "hit" : "hits"}
          </>
        )}
      </span>
    </span>
  );
}

const percent = (n: number) => `${Math.round(n)}%`;

function TeamLine({ teams }: { teams: NonNullable<RoundStats["teams"]> }) {
  return (
    <span className={css.roundTeams}>
      <span className={css.t}>T</span> {percent(teams.T.efficiency)} eff. · {percent(teams.T.accuracy)} acc.
      <span className={css.roundSep} aria-hidden>
        |
      </span>
      <span className={css.ct}>CT</span> {percent(teams.CT.efficiency)} eff. · {percent(teams.CT.accuracy)} acc.
    </span>
  );
}

export function RoundEnd({ store, players }: { store: MatchStore; players: PlayerSource | undefined }) {
  const roundEnd = useMatch(store, (s) => s.roundEnd);
  const teamOf = useTeamOf(store, players);
  if (!useShowing(roundEnd?.at ?? null, ROUND_END_MS) || !roundEnd) return null;
  const { result, stats } = roundEnd;
  const winner = result?.winner === "T" ? css.roundWonT : result?.winner === "CT" ? css.roundWonCt : "";
  return (
    // Keyed afresh for each round, so each plays from the start.
    <div key={`${roundEnd.id}@${roundEnd.at}`} className={css.roundEnd} role="status">
      {result && (
        <span className={`${css.roundWon} ${winner}`}>
          {result.title}
          {result.reason && <small>{result.reason}</small>}
        </span>
      )}
      {(stats?.best || stats?.damage) && (
        <span className={css.awards}>
          {stats.best && <Award kind="best" award={stats.best} teamOf={teamOf} />}
          {stats.damage && <Award kind="damage" award={stats.damage} teamOf={teamOf} />}
        </span>
      )}
      {stats?.teams && <TeamLine teams={stats.teams} />}
    </div>
  );
}
