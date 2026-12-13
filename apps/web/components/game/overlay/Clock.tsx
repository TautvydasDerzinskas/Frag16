"use client";

// The round clock, in the score strip and in Zombie Plague's meter. It ticks once a second on its own, and shows BOMB
// once the bomb is planted, with the time left on its fuse where the server sends it, beating in the last ten seconds.
import { useEffect, useState } from "react";
import { fuseUrgent } from "@/lib/game/match/fuse";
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
  const fuseEndsAt = useMatch(store, (s) => s.hud.bombEndsAt);
  const [now, setNow] = useState(() => Date.now());
  const ticking = planted ? fuseEndsAt !== null : endsAt !== null;
  useEffect(() => {
    if (!ticking) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [ticking]);
  if (planted) {
    const beat = fuseEndsAt !== null && fuseUrgent(fuseEndsAt - now);
    return (
      <span className={`${css.clock} ${css.planted} ${beat ? css.beat : ""}`} role="timer">
        {fuseEndsAt === null ? "BOMB" : `BOMB ${formatClock(fuseEndsAt - now)}`}
      </span>
    );
  }
  return <span className={css.clock}>{endsAt === null ? "–:––" : formatClock(endsAt - now)}</span>;
}
