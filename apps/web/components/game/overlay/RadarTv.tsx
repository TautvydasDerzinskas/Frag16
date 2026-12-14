"use client";

// The radar as a small TV between rounds (design/radar-extras.html, 4A; lib/game/match/radarTv): it switches on a
// moment after a round ends, in the radar's place (for the dead too, who have none), and off as the next round goes
// live. The result, with what it made of the last forecast; the next round and the score; then, unless the player
// turned it off, the luck roulette's three reels spin for the round ahead. The server's name and the map run along its
// foot. On classic rounds only: Zombie Plague, GunGame and CSDM have rounds of their own.
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import {
  forecast,
  type Luck,
  LUCK_WORDS,
  nextRound,
  type ReelSymbol,
  reelsFor,
  type Team,
  tvNextChange,
  type TvScene,
  tvSceneOf,
  verdict,
  type Verdict,
  VERDICT_WORDS,
} from "@/lib/game/match/radarTv";
import type { RoundResult } from "@/lib/game/match/roundEnd";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import overlay from "./Overlay.module.scss";
import css from "./RadarTv.module.scss";

/** What the TV needs from the page: the server and map seed the forecast, and the player may turn the roulette off. */
export type TvSetup = { server: string; map: string; roulette: boolean };

/** What the TV shows now. */
export type TvShow = {
  scene: TvScene;
  result: RoundResult;
  teams: Readonly<Record<Team, number>>;
  team: Team;
  round: number;
  luck: Luck;
  reels: readonly ReelSymbol[];
  /** What the round's result made of the forecast shown for it, if one was. */
  judged: Verdict | null;
};

/** The TV's scene for the last round's end, redrawn as each scene starts; null while it's off. */
export function useRadarTv(store: MatchStore, me: number | null, setup: TvSetup | undefined): TvShow | null {
  const end = useMatch(store, (s) => s.roundEnd);
  const team = useMatch(store, (s): Team | null => {
    const t = me === null ? undefined : s.players[me]?.team;
    return t === "T" || t === "CT" ? t : null;
  });
  const classic = useMatch(store, (s) => s.zombie === null && s.gunGame === null && s.csdm === null);
  const teams = useMatch(store, (s) => s.teams);
  const [now, setNow] = useState(() => Date.now());
  const at = end?.at ?? null;
  const live = end?.live !== undefined;
  useEffect(() => {
    if (at === null || live) return;
    const next = tvNextChange(Date.now() - at);
    if (next === null) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, at + next - Date.now()));
    return () => clearTimeout(timer);
  }, [at, live, now]);
  // The forecast the last TV showed, for the next round's end to judge.
  const shown = useRef<{ id: number; team: Team; luck: Luck } | null>(null);
  const scene = setup && classic && team ? tvSceneOf(end, now, setup.roulette) : null;
  const round = nextRound(teams);
  const seed = setup && team ? { server: setup.server, map: setup.map, round, team } : null;
  useEffect(() => {
    if ((scene === "spin" || scene === "luck") && end && seed)
      shown.current = { id: end.id, team: seed.team, luck: forecast(seed) };
  });
  if (!scene || !end?.result || !team || !seed) return null;
  const before = shown.current;
  const judged =
    before && before.id === end.id - 1 && before.team === team ? verdict(before.luck, end.result.winner, team) : null;
  return { scene, result: end.result, teams, team, round, luck: forecast(seed), reels: reelsFor(seed), judged };
}

const ICONS: Record<ReelSymbol, ReactNode> = {
  clover: (
    <svg viewBox="0 0 24 24" fill="var(--good)">
      <circle cx="12" cy="7" r="4.2" />
      <circle cx="7" cy="12" r="4.2" />
      <circle cx="17" cy="12" r="4.2" />
      <circle cx="12" cy="16" r="3.4" />
      <path d="M12 14 L13.2 22 L11 22 Z" />
    </svg>
  ),
  dice: (
    <svg viewBox="0 0 24 24">
      <rect x="3" y="3" width="18" height="18" rx="4" fill="var(--warn)" />
      <g fill="#1b1407">
        <circle cx="8" cy="8" r="1.8" />
        <circle cx="16" cy="16" r="1.8" />
        <circle cx="12" cy="12" r="1.8" />
        <circle cx="16" cy="8" r="1.8" />
        <circle cx="8" cy="16" r="1.8" />
      </g>
    </svg>
  ),
  skull: (
    <svg viewBox="0 0 24 24" fill="var(--bad)">
      <path d="M12 2C6.5 2 3 5.8 3 10.5c0 3 1.5 5 3.5 6V20h3v-2h1v2h3v-2h1v2h3v-3.5c2-1 3.5-3 3.5-6C21 5.8 17.5 2 12 2Z" />
      <g fill="#1b0c07">
        <circle cx="8.5" cy="11" r="2.4" />
        <circle cx="15.5" cy="11" r="2.4" />
        <path d="M12 13.5l1.4 2.5h-2.8Z" />
      </g>
    </svg>
  ),
};

const ORDER: readonly ReelSymbol[] = ["clover", "dice", "skull"];
/** Symbols each reel runs past before it lands: the stylesheet's reel-spin ends on the last of these plus one. */
const RUN = 9;

/** The three reels, spinning one after another to their landing, or landed. */
function Reels({ reels, spin }: { reels: readonly ReelSymbol[]; spin: boolean }) {
  return (
    <div className={css.reels}>
      {reels.map((pick, i) => (
        <div key={i} className={css.reel}>
          <div className={css.roll} data-spin={spin ? "true" : undefined} style={{ "--reel": i } as CSSProperties}>
            {Array.from({ length: RUN }, (_, n) => ORDER[(n + i) % ORDER.length]!)
              .concat(pick)
              .map((symbol, n) => (
                <i key={n}>{ICONS[symbol]}</i>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const LUCK_TONE: Record<Luck, string | undefined> = { lucky: css.good, even: css.warn, unlucky: css.bad };

function Scene({ show }: { show: TvShow }) {
  const { scene, result, teams, team, round, luck, reels, judged } = show;
  if (scene === "result") {
    const tone = result.winner === "T" ? css.t : result.winner === "CT" ? css.ct : undefined;
    return (
      <>
        <span className={css.small}>{result.winner ? `Round ${teams.T + teams.CT} over` : "Round over"}</span>
        <span className={`${css.huge} ${tone ?? ""}`}>{result.winner ? `${result.winner} win` : "Draw"}</span>
        {judged && (
          <span className={`${css.stamp} ${result.winner === team ? css.good : css.bad}`}>{VERDICT_WORDS[judged]}</span>
        )}
      </>
    );
  }
  if (scene === "next") {
    return (
      <>
        <span className={css.small}>Next up</span>
        <span className={css.huge}>R{round}</span>
        <span className={css.score}>
          <span className={css.t}>{teams.T}</span>
          <span className={css.small}>:</span>
          <span className={css.ct}>{teams.CT}</span>
        </span>
      </>
    );
  }
  return (
    <>
      <span className={css.small}>{scene === "spin" ? "Your luck this round" : `Round ${round}`}</span>
      <Reels reels={reels} spin={scene === "spin"} />
      {scene === "luck" && <span className={`${css.stamp} ${LUCK_TONE[luck]}`}>{LUCK_WORDS[luck]}</span>}
    </>
  );
}

/** The TV in the radar's place. */
export function RadarTv({ show, setup }: { show: TvShow; setup: TvSetup }) {
  return (
    <div className={`${overlay.radar} ${css.set}`} aria-hidden="true">
      <div className={css.screen}>
        {/* Keyed by its scene, so each comes in afresh, through a burst of static. */}
        <div key={show.scene} className={css.scene}>
          <Scene show={show} />
        </div>
        <div key={`static-${show.scene}`} className={css.burst} />
        <div className={css.ticker}>
          <span>
            {setup.server} · {setup.map}
          </span>
        </div>
      </div>
    </div>
  );
}
