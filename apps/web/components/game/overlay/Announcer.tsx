"use client";

// Ultimate Sounds' announcements in our HUD (design/hud-radio-streaks.html, option C): one at a time in a band just
// under the clock, away from the crosshair, gone in three seconds. Streaks in slanted words whose colour climbs with
// the level, landing on blood from Monster-Kill up; headshots and knife kills on blood and steel; the last player and
// a 1 vs 1 in plain lines. The plugin's sounds play as before.
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import type { PlayerSource } from "@/lib/game/engine/players";
import { type Announcement, ANNOUNCE_MS, BLOOD_TIER, HEADSHOT_SPLAT, markLine, SHINE_TIER, STREAK_COLOURS, STREAKS, streakSplat } from "@/lib/game/match/announce";
import type { TeamName } from "@/lib/game/match/messages";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { BloodSplat } from "./BloodSplat";
import css from "./Overlay.module.scss";

type TeamOf = (name: string) => TeamName | undefined;

const teamClass = (team: TeamName | undefined) => (team === "T" ? css.t : team === "CT" ? css.ct : undefined);
const vars = (values: Record<string, string>) => values as CSSProperties;

function Line({ text, names, teamOf }: { text: string; names: string[]; teamOf: TeamOf }) {
  return (
    <span className={css.announceLine}>
      {markLine(text, names).map((part, i) => (
        <span key={i} className={part.name ? teamClass(teamOf(part.name)) : part.hp ? css.announceHp : undefined}>{part.text}</span>
      ))}
    </span>
  );
}

function Shout({ shout, teamOf }: { shout: Announcement; teamOf: TeamOf }): ReactNode {
  switch (shout.kind) {
    case "streak": {
      const { tier, who } = shout;
      return (
        <div className={css.announceStack}>
          {tier >= BLOOD_TIER && <BloodSplat className={css.splat} spec={streakSplat(tier)} />}
          <span className={`${css.announceWho} ${teamClass(teamOf(who)) ?? ""}`}>{who}</span>
          <span className={`${css.announceWord} ${tier >= SHINE_TIER ? css.announceShine : ""}`} style={vars({ "--tier": STREAK_COLOURS[tier - 1]!, "--size": `${24 + Math.round(tier * 1.2)}px` })}>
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
          <span className={css.announceWho}>You owned <span className={teamClass(teamOf(shout.victim))}>{shout.victim}</span></span>
        </div>
      );
    case "knife":
      return (
        <>
          <span className={css.announceCut}>
            <span className={css.announceSteel} style={vars({ "--size": "30px" })}>Humiliation</span>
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
          <span className={css.announceWord} style={vars({ "--tier": "#ffffff", "--size": "24px" })}>Last one standing</span>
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
          <span className={`${css.plate} ${css.ct}`}>{shout.ct}{shout.ctHp !== null && <small>{shout.ctHp} HP</small>}</span>
          <span className={css.vs}>VS</span>
          <span className={`${css.plate} ${css.t}`}>{shout.t}{shout.tHp !== null && <small>{shout.tHp} HP</small>}</span>
        </div>
      );
  }
}

export function Announcer({ store, players, low }: { store: MatchStore; players: PlayerSource | undefined; /** Under Zombie Plague's taller meter. */ low: boolean }) {
  const announcement = useMatch(store, (s) => s.announcement);
  const roster = useMatch(store, (s) => s.players);
  const [now, setNow] = useState(() => Date.now());
  // A new one is newer than `now`, so it shows at once; this hides it when its time is up.
  useEffect(() => {
    if (!announcement) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, announcement.at + ANNOUNCE_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [announcement]);
  if (!announcement || now - announcement.at >= ANNOUNCE_MS) return null;
  const teamOf: TeamOf = (name) => {
    const player = players?.read().find((p) => p.name === name);
    return player ? roster[player.index]?.team : undefined;
  };
  const { shout } = announcement;
  return (
    // Keyed afresh for each, so a new one plays from the start.
    <div key={`${announcement.id}@${announcement.at}`} style={{ display: "contents" }}>
      {shout.kind === "streak" && shout.tier >= SHINE_TIER && <div className={css.announceFlash} />}
      <div className={`${css.announce} ${low ? css.announceLow : ""}`} role="status">
        <Shout shout={shout} teamOf={teamOf} />
      </div>
    </div>
  );
}
