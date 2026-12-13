"use client";

// The planted bomb's fuse along the top of the screen (design/hud-bomb-death.html, option D): a glowing line that
// burns in from both ends toward the middle, amber until the last ten seconds, then red. The burn is one CSS
// animation, set up once per fuse, so nothing re-renders while it runs.
import { type CSSProperties, useEffect, useState } from "react";
import { fuseBurn } from "@/lib/game/match/fuse";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import css from "./Overlay.module.scss";

function Burn({ plantedAt, endsAt }: { plantedAt: number; endsAt: number }) {
  const [burn] = useState(() => fuseBurn(plantedAt, endsAt, Date.now()));
  const [urgent, setUrgent] = useState(burn.urgentInMs === 0);
  useEffect(() => {
    if (urgent) return;
    const turn = setTimeout(() => setUrgent(true), burn.urgentInMs);
    return () => clearTimeout(turn);
  }, [burn, urgent]);
  const style = { "--from": burn.from, "--burn": `${burn.burnMs}ms` } as CSSProperties;
  return (
    <div className={`${css.fuse} ${urgent ? css.fuseUrgent : ""}`} aria-hidden="true">
      <i style={style} />
    </div>
  );
}

/** Shown while a planted bomb's fuse is known (the server sends it; see BOMB_FUSE_WINDOW_MS in state.ts). */
export function FuseEdge({ store }: { store: MatchStore }) {
  const plantedAt = useMatch(store, (s) => (s.hud.bomb === "planted" ? s.hud.plantedAt : null));
  const endsAt = useMatch(store, (s) => (s.hud.bomb === "planted" ? s.hud.bombEndsAt : null));
  if (plantedAt === null || endsAt === null) return null;
  return <Burn key={endsAt} plantedAt={plantedAt} endsAt={endsAt} />;
}
