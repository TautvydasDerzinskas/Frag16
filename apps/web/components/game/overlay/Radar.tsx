"use client";

// The radar in the top left (design/hud-fps.html, drawn in its frames), in place of the game's: a square that turns
// with the camera, with what it faces up. Teammates are dots in their team's colour, an arrow up or down for one on
// another floor, gliding between the server's once-a-second positions (lib/game/match/radar). Terrorists also see the
// bomb, dropped or planted. React draws which marks there are; a frame loop moves them by transform alone, so nothing
// repaints per frame and the HUD itself doesn't redraw.
import { useEffect, useRef } from "react";
import type { View, ViewSource } from "@/lib/game/engine/view";
import type { Player } from "@/lib/game/match/state";
import { markAt, type Point, type RadarMark, radarSpot } from "@/lib/game/match/radar";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { hudLength } from "@/lib/game/hudSize";
import css from "./Overlay.module.scss";
import { teamClass } from "./teams";

/** The radar's side in the HUD's designed pixels, as .radar has it; marks keep MARGIN clear of its sides. */
const SIZE = 118;
const HALF = SIZE / 2;
const MARGIN = 7;
/** The bomb's mark among the teammates' (player indexes start at 1). */
const BOMB = 0;

type Mate = { index: number; mark: RadarMark; player: Player };

/** Moves a mark to where `p` shows for `camera`, writing only what changed. */
function place(el: HTMLElement | undefined, camera: View, p: Point): void {
  if (!el) return;
  const spot = radarSpot(camera, p);
  const reach = HALF - MARGIN;
  el.style.transform = `translate3d(${hudLength(HALF + spot.x * reach)}, ${hudLength(HALF + spot.y * reach)}, 0)`;
  if (el.dataset.level !== spot.level) el.dataset.level = spot.level;
  const edge = spot.edge ? "true" : "false";
  if (el.dataset.edge !== edge) el.dataset.edge = edge;
}

type Props = { store: MatchStore; me: number | null; view: ViewSource };

export function Radar({ store, me, view }: Props) {
  const team = useMatch(store, (s) => (me === null ? undefined : s.players[me]?.team));
  const radar = useMatch(store, (s) => s.radar);
  const players = useMatch(store, (s) => s.players);
  const mates: Mate[] = [];
  for (const [key, mark] of Object.entries(radar.marks)) {
    const index = Number(key);
    const player = players[index];
    if (index !== me && player && !player.dead && player.team === team) mates.push({ index, mark, player });
  }
  // Only terrorists hear where the bomb was dropped; the plant goes to everyone, but the game shows it to them alone.
  const bomb = team === "T" ? radar.bomb : null;

  const els = useRef(new Map<number, HTMLElement>());
  const shown = useRef({ mates, bomb });
  shown.current = { mates, bomb };
  useEffect(() => {
    let frame = 0;
    const move = () => {
      frame = requestAnimationFrame(move);
      const camera = view.read();
      const now = Date.now();
      for (const { index, mark } of shown.current.mates) place(els.current.get(index), camera, markAt(mark, now));
      if (shown.current.bomb) place(els.current.get(BOMB), camera, shown.current.bomb);
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [view]);
  const keep = (index: number) => (el: HTMLElement | null) => {
    if (el) els.current.set(index, el);
    else els.current.delete(index);
  };

  return (
    <div className={css.radar} aria-hidden="true">
      <span className={css.radarCone} />
      {bomb && <span ref={keep(BOMB)} className={css.radarBomb} data-planted={bomb.planted ? "true" : undefined} />}
      {mates.map(({ index, player }) => (
        <span
          key={index}
          ref={keep(index)}
          className={`${css.radarMate} ${teamClass(player.team) ?? ""}`}
          data-bomb={player.bomb ? "true" : undefined}
        >
          <i />
        </span>
      ))}
      <span className={css.radarMe} />
    </div>
  );
}
