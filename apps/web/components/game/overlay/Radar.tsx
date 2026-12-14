"use client";

// The radar in the top left (design/hud-radar-map.html, B for size, look and marks), in place of the game's: a square
// that turns with the camera, with what it faces up, over a picture of the map seen from above when the map has one
// (@frag16/protocol/radar). Teammates are ringed dots in their team's colour, an arrow up or down for one on another
// floor, gliding between the server's once-a-second positions (lib/game/match/radar). Terrorists also see the bomb,
// dropped or planted. React draws which marks there are; a frame loop moves them and the picture by transform alone,
// so nothing repaints per frame and the HUD itself doesn't redraw. On a small screen the radar is smaller (its
// stylesheet caps it at 30% of the picture's height), so the loop works in the pixels it measures.
//
// Its extras (design/radar-extras.html): a map without a picture gets a survey grid fixed to the map, north marked
// on the rim and the map's name at the foot (1A); carrying the bomb in a bomb zone, as the HUD's PLANT HERE flag says,
// its rim glows red with a PLANT tag (2A); and the bomb blown or defused blooms where it was planted (3C).
import type { RadarPicture } from "@frag16/protocol/radar";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { View, ViewSource } from "@/lib/game/engine/view";
import type { Player } from "@/lib/game/match/state";
import {
  BLAST_PLAYS_MS,
  BLAST_UNITS,
  markAt,
  type Point,
  RADAR_SIDE,
  type RadarMark,
  radarGridView,
  radarMapView,
  radarNorth,
  radarOffset,
  radarScale,
  radarSpot,
} from "@/lib/game/match/radar";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import css from "./Overlay.module.scss";
import { teamClass } from "./teams";
import { useShowing } from "./useShowing";

/** The bomb's mark among the teammates' (player indexes start at 1). */
const BOMB = 0;
/** How far in from the rim the grid's N sits, in the HUD's designed pixels. */
const NORTH_INSET = 10;
/** The blast's embers, flying out from the bomb (their directions are in the stylesheet). */
const EMBERS = 8;

type Mate = { index: number; mark: RadarMark; player: Player };

const px = (n: number) => `${Math.round(n * 10) / 10}px`;

/** Moves a mark to where `p` shows for `camera` on a radar `side` pixels wide, writing only what changed. */
function place(el: HTMLElement | undefined, camera: View, p: Point, side: number): void {
  if (!el) return;
  const spot = radarSpot(camera, p);
  const { reach } = radarScale(side);
  el.style.transform = `translate3d(${px(side / 2 + spot.x * reach)}, ${px(side / 2 + spot.y * reach)}, 0)`;
  if (el.dataset.level !== spot.level) el.dataset.level = spot.level;
  const edge = spot.edge ? "true" : "false";
  if (el.dataset.edge !== edge) el.dataset.edge = edge;
}

type Props = {
  store: MatchStore;
  me: number | null;
  view: ViewSource;
  /** The map's picture from above; without one the radar shows a survey grid. */
  picture?: RadarPicture;
  /** The map's name, at the grid's foot. */
  map?: string;
};

export function Radar({ store, me, view, picture, map: mapName }: Props) {
  const team = useMatch(store, (s) => (me === null ? undefined : s.players[me]?.team));
  const radar = useMatch(store, (s) => s.radar);
  const players = useMatch(store, (s) => s.players);
  const zone = useMatch(store, (s) => s.hud.bomb === "in-zone");
  const mates: Mate[] = [];
  for (const [key, mark] of Object.entries(radar.marks)) {
    const index = Number(key);
    const player = players[index];
    if (index !== me && player && !player.dead && player.team === team) mates.push({ index, mark, player });
  }
  // Only terrorists hear where the bomb was dropped; the plant goes to everyone, but the game shows it to them alone.
  const bomb = team === "T" ? radar.bomb : null;
  // The round is over by the blast, so everyone sees where it was.
  const { blast } = radar;
  const blooming = useShowing(blast?.at ?? null, BLAST_PLAYS_MS);
  // Which picture has loaded, so a map change hides the last map's until the next one is in.
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const shows = picture !== undefined && failed !== picture.src;

  const root = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLImageElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const north = useRef<HTMLSpanElement>(null);
  const fx = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<number, HTMLElement>());
  const shown = useRef({ mates, bomb, blast, picture: shows ? picture : undefined });
  shown.current = { mates, bomb, blast, picture: shows ? picture : undefined };
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let side = el.clientWidth;
    const resized = new ResizeObserver(() => {
      side = el.clientWidth;
    });
    resized.observe(el);
    // A size is written only as the radar's changes (a new element is written afresh: its data-side is unset).
    const sized = (target: HTMLElement, write: () => void) => {
      const size = String(side);
      if (target.dataset.side === size) return;
      write();
      target.dataset.side = size;
    };
    let frame = 0;
    const move = () => {
      frame = requestAnimationFrame(move);
      if (!side) return;
      const camera = view.read();
      const now = Date.now();
      const { mates, bomb, blast, picture } = shown.current;
      for (const { index, mark } of mates) place(els.current.get(index), camera, markAt(mark, now), side);
      if (bomb) place(els.current.get(BOMB), camera, bomb, side);
      const img = map.current;
      if (img && picture) {
        const at = radarMapView(camera, picture, side);
        sized(img, () => {
          img.style.inlineSize = `${at.width}px`;
          img.style.blockSize = `${at.height}px`;
        });
        img.style.transform = at.transform;
      }
      const lines = grid.current;
      if (lines) {
        const at = radarGridView(camera, side);
        sized(lines, () => {
          lines.style.inlineSize = `${at.size}px`;
          lines.style.blockSize = `${at.size}px`;
          lines.style.setProperty("--cell", `${at.cell}px`);
          lines.style.setProperty("--major", `${at.major}px`);
        });
        lines.style.transform = at.transform;
      }
      const n = north.current;
      if (n) {
        const at = radarNorth(camera, side, (side * NORTH_INSET) / RADAR_SIDE);
        n.style.transform = `translate3d(${px(side / 2 + at.x)}, ${px(side / 2 + at.y)}, 0)`;
      }
      const spot = fx.current;
      if (spot && blast) {
        sized(spot, () => spot.style.setProperty("--r", px(BLAST_UNITS * radarScale(side).perUnit)));
        const at = radarOffset(camera, blast, side);
        spot.style.transform = `translate3d(${px(side / 2 + at.x)}, ${px(side / 2 + at.y)}, 0)`;
      }
    };
    move();
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
    };
  }, [view]);
  const keep = (index: number) => (el: HTMLElement | null) => {
    if (el) els.current.set(index, el);
    else els.current.delete(index);
  };
  const mask: CSSProperties | undefined = picture && {
    maskImage: `url("${picture.mask}")`,
    WebkitMaskImage: `url("${picture.mask}")`,
  };

  return (
    <div
      ref={root}
      className={css.radar}
      data-map={shows ? "true" : undefined}
      data-zone={zone ? "true" : undefined}
      data-jolt={blooming && blast?.kind === "exploded" ? "true" : undefined}
      aria-hidden="true"
    >
      {shows ? (
        <img
          key={picture.src}
          ref={map}
          className={css.radarMap}
          src={picture.src}
          alt=""
          decoding="async"
          draggable={false}
          style={mask}
          data-loaded={loaded === picture.src ? "true" : undefined}
          onLoad={() => setLoaded(picture.src)}
          onError={() => setFailed(picture.src)}
        />
      ) : (
        <>
          <div ref={grid} className={css.radarGrid} />
          <span ref={north} className={css.radarNorth}>
            N
          </span>
          {mapName && <span className={css.radarName}>{mapName}</span>}
        </>
      )}
      {blast && (
        <div key={blast.at} ref={fx} className={css.radarBlast} data-kind={blast.kind}>
          <i className={css.radarHeat} />
          {blast.kind === "exploded" && <i className={css.radarScorch} />}
          {blooming && <i className={css.radarBloom} />}
          {blooming && blast.kind === "exploded" && (
            <span className={css.radarEmbers}>
              {Array.from({ length: EMBERS }, (_, i) => (
                <i key={i} />
              ))}
            </span>
          )}
        </div>
      )}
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
      {zone && <span className={css.radarPlant}>PLANT</span>}
    </div>
  );
}
