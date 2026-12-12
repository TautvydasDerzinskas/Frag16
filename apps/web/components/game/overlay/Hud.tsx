"use client";

// The HUD, style C (broadcast): health and armour bottom left, the bomb and buy-zone flags above them, War3FT's
// panel and the server's status line (target ID, a plugin's text) above those, scores and
// the round clock in a strip at the top, money bottom right. Ammunition stays the game's own: the flag that hides it
// also turns off weapon switching. Each part re-renders only when its own numbers change; the clock ticks once a
// second on its own.
import { useEffect, useState } from "react";
import type { PlayerSource } from "@/lib/game/engine/players";
import type { TeamName } from "@/lib/game/match/messages";
import { formatStatus } from "@/lib/game/match/statusBar";
import { RACES } from "@/lib/game/match/war3";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { BombIcon, CartIcon, DefuserIcon } from "./icons";
import { BoltIcon, ItemIcon, RaceEmblem } from "./war3Icons";
import css from "./Overlay.module.scss";

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

export function formatClock(msLeft: number): string {
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Clock({ store }: { store: MatchStore }) {
  const endsAt = useMatch(store, (s) => s.hud.roundEndsAt);
  const planted = useMatch(store, (s) => s.hud.bomb === "planted");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt === null || planted) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [endsAt, planted]);
  if (planted) return <span className={`${css.clock} ${css.planted}`}>BOMB</span>;
  return <span className={css.clock}>{endsAt === null ? "–:––" : formatClock(endsAt - now)}</span>;
}

function Strip({ store }: { store: MatchStore }) {
  const teams = useMatch(store, (s) => s.teams);
  return (
    <div className={css.strip} aria-label={`Terrorists ${teams.T}, Counter-Terrorists ${teams.CT}`}>
      <span className={css.t}>{teams.T}</span>
      <Clock store={store} />
      <span className={css.ct}>{teams.CT}</span>
    </div>
  );
}

function Vitals({ store }: { store: MatchStore }) {
  const health = useMatch(store, (s) => s.hud.health);
  const armor = useMatch(store, (s) => s.hud.armor);
  return (
    <div className={css.vitals}>
      <span className={`${css.big} ${health <= 25 ? css.low : ""}`}>{health}<small> HP</small></span>
      <span className={css.big} style={{ opacity: 0.85 }}>{armor}<small> AR</small></span>
    </div>
  );
}

function Flags({ store }: { store: MatchStore }) {
  const bomb = useMatch(store, (s) => s.hud.bomb);
  const buyZone = useMatch(store, (s) => s.hud.buyZone);
  const defuser = useMatch(store, (s) => s.hud.defuser);
  return (
    <div className={css.flags}>
      {buyZone && <span className={`${css.flag} ${css.buyFlag}`}><CartIcon />BUY</span>}
      {defuser && <span className={`${css.flag} ${css.defuseFlag}`}><DefuserIcon />KIT</span>}
      {(bomb === "carrying" || bomb === "in-zone") && (
        <span className={`${css.flag} ${bomb === "in-zone" ? css.bombZone : css.bomb} ${css.pulse}`}>
          <BombIcon />{bomb === "in-zone" ? "PLANT HERE" : "BOMB"}
        </span>
      )}
    </div>
  );
}

const teamClass = (team: TeamName | undefined) => (team === "T" ? css.t : team === "CT" ? css.ct : undefined);

/** The server's status line: CS's target ID, or a plugin's text such as War3FT's race and XP. */
function StatusLine({ store, players }: { store: MatchStore; players: PlayerSource | undefined }) {
  const status = useMatch(store, (s) => s.status);
  const roster = useMatch(store, (s) => s.players);
  let info: ReturnType<PlayerSource["read"]> | undefined;
  const nameOf = (index: number) => (info ??= players?.read() ?? []).find((p) => p.index === index)?.name;
  const lines = Object.keys(status.lines).map(Number).sort((a, b) => a - b)
    .map((n) => formatStatus(status.lines[n] ?? "", status.values, nameOf))
    .filter((segments) => segments.length > 0);
  if (lines.length === 0) return null;
  return (
    <div className={css.status}>
      {lines.map((segments, n) => (
        <p key={n}>
          {segments.map((s, i) => <span key={i} className={s.player === undefined ? undefined : teamClass(roster[s.player]?.team)}>{s.text}</span>)}
        </p>
      ))}
    </div>
  );
}

const RING = 27;
const count = (n: number) => n.toLocaleString("en-US");

/**
 * War3FT, option D (design/war3-hud.html): the race emblem in a ring that fills with XP towards the next level, the
 * level on it, and the race, XP, items and a ready ultimate beside it.
 */
function War3Panel({ store }: { store: MatchStore }) {
  const war3 = useMatch(store, (s) => s.war3);
  const ultimate = useMatch(store, (s) => s.hud.ultimate);
  if (!war3) return null;
  const race = RACES[war3.race] ?? RACES[0]!;
  const progress = war3.next === null ? 1 : war3.next > 0 ? Math.min(1, war3.xp / war3.next) : 0;
  const xp = war3.race === 0 ? "Choose a race" : war3.next === null ? `${count(war3.xp)} XP · top level` : `${count(war3.xp)} / ${count(war3.next)} XP`;
  return (
    <div className={`${css.war3} ${css[`race${war3.race}`] ?? ""}`}>
      <span className={css.ring}>
        <svg className={css.ringTrack} viewBox="0 0 62 62" aria-hidden="true" focusable="false">
          <circle className={css.ringBase} cx="31" cy="31" r={RING} />
          {progress > 0 && <circle className={css.ringFill} cx="31" cy="31" r={RING} pathLength={1} strokeDasharray={`${progress} 1`} />}
        </svg>
        <span className={css.emblem}><RaceEmblem race={war3.race} /></span>
        {war3.race > 0 && <span className={css.levelBadge} aria-label={`Level ${war3.level}`}>{war3.level}</span>}
      </span>
      <span className={css.war3Info}>
        <b className={css.raceName}>{race.name}</b>
        <span className={css.xpText}>{xp}</span>
        {(war3.items.length > 0 || ultimate) && (
          <span className={css.war3Items}>
            {war3.items.map((item) => (
              <span key={item.key} className={css.war3Item} title={item.name}>
                <ItemIcon item={item.key} />{item.short}{item.charges !== undefined && <small> ×{item.charges}</small>}
              </span>
            ))}
            {ultimate && <span className={`${css.ultimate} ${css.pulse}`}><BoltIcon />Ultimate ready</span>}
          </span>
        )}
      </span>
    </div>
  );
}

function Wallet({ store }: { store: MatchStore }) {
  const cash = useMatch(store, (s) => s.hud.money);
  return <div className={`${css.wallet} ${css.money}`}>{money(cash)}</div>;
}

/** Shown while we're alive on a team; spectators and the dead see the game's own spectator view. */
export function Hud({ store, me, players }: { store: MatchStore; me: number | null; players: PlayerSource | undefined }) {
  const alive = useMatch(store, (s) => {
    const p = me === null ? undefined : s.players[me];
    return !!p && !p.dead && (p.team === "T" || p.team === "CT") && s.hud.health > 0;
  });
  return (
    <div className={css.hud}>
      <Strip store={store} />
      <div className={css.corner}>
        <StatusLine store={store} players={players} />
        {alive && <><War3Panel store={store} /><Flags store={store} /><Vitals store={store} /></>}
      </div>
      {alive && <Wallet store={store} />}
    </div>
  );
}
