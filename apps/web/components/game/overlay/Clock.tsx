"use client";

// The round clock, in the score strip and in Zombie Plague's meter. It ticks once a second on its own, and shows BOMB
// once the bomb is planted, with the time left on its fuse where the server sends it, beating in the last ten seconds.
import { useEffect, useState } from "react";
import { formatClock, warmupText } from "@/lib/game/match/clock";
import { fuseUrgent } from "@/lib/game/match/fuse";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import css from "./Overlay.module.scss";

export function Clock({ store }: { store: MatchStore }) {
  const warmup = useMatch(store, (s) => s.hud.warmupSeconds);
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
  if (warmup !== null)
    return (
      <span className={css.clock} role="timer">
        {warmupText(warmup)}
      </span>
    );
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
