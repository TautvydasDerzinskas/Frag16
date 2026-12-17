"use client";

// Ultimate Sounds' announcements in our HUD (design/hud-radio-streaks.html, option C): one at a time in a band just
// under the clock, away from the crosshair, gone in three seconds. Streaks in slanted words whose colour climbs with
// the level, landing on blood from Monster-Kill up; headshots and knife kills on blood and steel; the last player and
// a 1 vs 1 in plain lines. The plugin's sounds play as before. The game's own "bomb planted" shows here too.
import type { CSSProperties, ReactNode } from "react";
import type { PlayerSource } from "@/lib/game/engine/players";
import {
  type Announcement,
  ANNOUNCE_MS,
  BLOOD_TIER,
  HEADSHOT_SPLAT,
  markLine,
  SHINE_TIER,
  STREAK_COLOURS,
  STREAKS,
  streakSplat,
} from "@/lib/game/match/announce";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { BloodSplat } from "./BloodSplat";
import { BombIcon } from "./icons";
import css from "./Overlay.module.scss";
import { type TeamOf, teamClass, useTeamOf } from "./teams";
import { useShowing } from "./useShowing";

// --size is a word's size in the HUD's designed pixels (.announceWord grows it with the HUD).
const vars = (values: Record<string, string>) => values as CSSProperties;

function Line({ text, names, teamOf }: { text: string; names: string[]; teamOf: TeamOf }) {
  return (
    <span className={css.announceLine}>
      {markLine(text, names).map((part, i) => (
        <span key={i} className={part.name ? teamClass(teamOf(part.name)) : part.hp ? css.announceHp : undefined}>
          {part.text}
        </span>
      ))}
    </span>
  );
}

function Shout({ shout, teamOf }: { shout: Announcement; teamOf: TeamOf }): ReactNode {
  switch (shout.kind) {
    case "roundStreak":
      return (
        <span className={css.roundStreak}>
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path
              fill="currentColor"
              d="M15 0q1 7-6 13l-2-5C-3 24 11 31 14 31q-6-6 4-14-1 4 3 7l2-3q1 6-3 10 14-4 7-21l-3 6C24 10 20 4 15 0Z"
            />
          </svg>
          <b>{shout.kills}</b> Kill streak
        </span>
      );
    case "streak": {
      const { tier, who } = shout;
      return (
        <div className={css.announceStack}>
          {tier >= BLOOD_TIER && <BloodSplat className={css.splat} spec={streakSplat(tier)} />}
          <span className={`${css.announceWho} ${teamClass(teamOf(who)) ?? ""}`}>{who}</span>
          <span
            className={`${css.announceWord} ${tier >= SHINE_TIER ? css.announceShine : ""}`}
            style={vars({ "--tier": STREAK_COLOURS[tier - 1]!, "--size": String(24 + Math.round(tier * 1.2)) })}
          >
            {STREAKS[tier - 1]}
          </span>
        </div>
      );
    }
    case "headshot":
      return (
        <div className={css.announceStack}>
          <BloodSplat className={css.splat} spec={HEADSHOT_SPLAT} />
          <span className={css.announceSteel}>Headshot</span>
          <span className={css.announceWho}>
            You owned <span className={teamClass(teamOf(shout.victim))}>{shout.victim}</span>
          </span>
        </div>
      );
    case "knife":
      return (
        <>
          <span className={css.announceCut}>
            <span className={css.announceSteel} style={vars({ "--size": "30" })}>
              Humiliation
            </span>
            <svg className={css.slash} viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden focusable={false}>
              <path className={css.slashCut} d="M10 86 L390 18" pathLength={1} />
              <path className={css.slashShine} d="M14 82 L386 22" pathLength={1} />
            </svg>
          </span>
          <Line text={shout.line} names={[shout.killer, shout.victim]} teamOf={teamOf} />
        </>
      );
    case "last":
      return (
        <>
          <span className={css.announceWord} style={vars({ "--tier": "#ffffff", "--size": "24" })}>
            Last one standing
          </span>
          <span className={css.announceLine}>
            <span className={css.t}>{shout.t}</span> vs <span className={css.ct}>{shout.ct}</span>
            {" · "}
            <Line text={shout.line} names={[shout.who]} teamOf={teamOf} />
          </span>
        </>
      );
    case "duel":
      return (
        <div className={css.duel}>
          <span className={`${css.plate} ${css.ct}`}>
            {shout.ct}
            {shout.ctHp !== null && <small>{shout.ctHp} HP</small>}
          </span>
          <span className={css.vs}>VS</span>
          <span className={`${css.plate} ${css.t}`}>
            {shout.t}
            {shout.tHp !== null && <small>{shout.tHp} HP</small>}
          </span>
        </div>
      );
    case "bomb":
      return (
        <span className={css.bombPlanted}>
          <span className={css.bombPlantedIcon}>
            <BombIcon />
          </span>
          <span className={css.announceWord} style={vars({ "--tier": "#ff4b3b", "--size": "26" })}>
            Bomb planted
          </span>
        </span>
      );
  }
}

/** In the band under the clock (Hud.tsx), above the round's end when both show. */
export function Announcer({ store, players }: { store: MatchStore; players: PlayerSource | undefined }) {
  const announcement = useMatch(store, (s) => s.announcement);
  const teamOf = useTeamOf(store, players);
  if (!useShowing(announcement?.at ?? null, ANNOUNCE_MS) || !announcement) return null;
  return (
    // Keyed afresh for each, so a new one plays from the start.
    <div key={`${announcement.id}@${announcement.at}`} className={css.announce} role="status">
      <Shout shout={announcement.shout} teamOf={teamOf} />
    </div>
  );
}

/** Godlike and Holy Shit flash the screen's edge red, once: over the whole screen, so outside the band. */
export function AnnounceFlash({ store }: { store: MatchStore }) {
  const announcement = useMatch(store, (s) => s.announcement);
  const showing = useShowing(announcement?.at ?? null, ANNOUNCE_MS);
  const shout = announcement?.shout;
  if (!showing || shout?.kind !== "streak" || shout.tier < SHINE_TIER) return null;
  return <div key={`${announcement!.id}@${announcement!.at}`} className={css.announceFlash} />;
}
