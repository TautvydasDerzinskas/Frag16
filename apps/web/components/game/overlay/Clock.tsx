"use client";

// The round clock, in the score strip and in Zombie Plague's meter. It ticks once a second on its own, and shows BOMB
// once the bomb is planted.
import { useEffect, useState } from "react";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import css from "./Overlay.module.scss";

export function formatClock(msLeft: number): string {
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function Clock({ store }: { store: MatchStore }) {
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
