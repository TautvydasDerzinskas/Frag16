"use client";

// The HUD, style C (broadcast): health and armour bottom left, the bomb and buy-zone flags above them, scores and
// the round clock in a strip at the top, money and ammunition bottom right. Each part re-renders only when its own
// numbers change; the clock ticks once a second on its own.
import { useEffect, useState } from "react";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { BombIcon, CartIcon, DefuserIcon } from "./icons";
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

function Wallet({ store }: { store: MatchStore }) {
  const cash = useMatch(store, (s) => s.hud.money);
  const clip = useMatch(store, (s) => s.hud.clip);
  const reserve = useMatch(store, (s) => s.hud.reserve);
  return (
    <div className={css.wallet}>
      <div className={css.money}>{money(cash)}</div>
      {clip >= 0 && <span className={css.big}>{clip}<small> / {reserve}</small></span>}
    </div>
  );
}

/** Shown while we're alive on a team; spectators and the dead see the game's own spectator view. */
export function Hud({ store, me }: { store: MatchStore; me: number | null }) {
  const alive = useMatch(store, (s) => {
    const p = me === null ? undefined : s.players[me];
    return !!p && !p.dead && (p.team === "T" || p.team === "CT") && s.hud.health > 0;
  });
  return (
    <div className={css.hud}>
      <Strip store={store} />
      {alive && <><Vitals store={store} /><Flags store={store} /><Wallet store={store} /></>}
    </div>
  );
}
