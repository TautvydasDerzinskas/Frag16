"use client";

// The in-game HUD over a stand-in for the game, in one moment of a match at a time (lib/game/match/preview.ts).
// Picking a moment plays its messages again, so its banner and feed show from the start. It renders only in the
// browser: every moment depends on the time it's shown at.
import { useEffect, useState } from "react";
import type { PlayerSource } from "@/lib/game/engine/players";
import { MOMENTS, type Moment, PREVIEW_ME, PREVIEW_PLAYERS, previewState } from "@/lib/game/match/preview";
import { MatchStore } from "@/lib/game/match/store";
import { Hud } from "./Hud";
import overlay from "./Overlay.module.scss";
import css from "./HudPreview.module.scss";

const players: PlayerSource = { read: () => PREVIEW_PLAYERS };

export function HudPreview({ initial }: { initial: Moment }) {
  const [moment, setMoment] = useState(initial);
  const [store, setStore] = useState<MatchStore | null>(null);
  useEffect(() => {
    const store = new MatchStore();
    store.update(() => previewState(initial, Date.now()));
    setStore(store);
  }, [initial]);
  const show = (next: Moment) => {
    setMoment(next);
    store?.update(() => previewState(next, Date.now()));
  };
  return (
    <main className={css.page}>
      <h1 className={css.title}>HUD preview</h1>
      <div className={css.moments} role="group" aria-label="Moment">
        {(Object.keys(MOMENTS) as Moment[]).map((key) => (
          <button key={key} type="button" className={`btn sm ${key === moment ? "primary" : ""}`} aria-pressed={key === moment} onClick={() => show(key)}>
            {MOMENTS[key]}
          </button>
        ))}
      </div>
      <div className={css.stage}>
        {store && (
          <div className={overlay.overlay}>
            <Hud store={store} me={PREVIEW_ME} players={players} />
          </div>
        )}
      </div>
    </main>
  );
}
