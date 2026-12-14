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
//
// On Zombie Plague (design/radar-zombie.html, radarLook): the map's picture goes dark, lit round the player like a
// torch (1B); a zombie sees it through green night vision with glitter rising, and the nemesis in blood, splattered,
// dripping and beating (2D). Their glitter and drips move by transform and opacity alone, and stand still without
// motion.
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
  RADAR_DRIPS,
  RADAR_GLITTER,
  RADAR_MOTES,
  radarOffset,
  radarLook,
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
/** The nemesis's blood splattered in two corners, in the radar's 140 designed pixels: each a blob, spikes and drops. */
const SPLATTER = [
  "M139.9 10L141.2 13.8L138.6 16.6L135.1 17.5L132 21.9L128.2 19.1L124.7 17.3L122.7 13.9L121.9 10L123.5 6.5L125.7 3.7L127.7 -0.4L132 1.4L135.7 1.1L139.5 2.5L142.8 5.5ZM130.6 9.1L133.4 10.9L123.4 24.2ZM130.9 8L133.1 12L111.8 21.6ZM130.9 9.6L133.1 10.4L122.4 35ZM131.3 9L132.7 11L110.3 23.6ZM132.3 8.6L131.7 11.4L109.5 5.7ZM133.1 7L130.9 13L113.3 3ZM131.3 6.8L132.7 13.2L105.7 15.9ZM128.7 9.9L135.3 10.1L131.2 36.8ZM120.5 26.3a1.6 1.6 0 1 0 3.1 0a1.6 1.6 0 1 0 -3.1 0ZM108.7 22.8a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0ZM120.6 37.3a0.9 0.9 0 1 0 1.7 0a0.9 0.9 0 1 0 -1.7 0ZM107.1 24.9a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0 -2.2 0ZM105.7 5.3a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0ZM110.3 2.1a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0ZM102.3 16.4a1 1 0 1 0 1.9 0a1 1 0 1 0 -1.9 0ZM129.6 39.3a1.6 1.6 0 1 0 3.1 0a1.6 1.6 0 1 0 -3.1 0Z",
  "M16.3 128L14.8 131.6L11.7 133.7L8.8 134.9L6 136.8L3.5 134.1L-1.1 135.1L-2.9 131.7L-1.8 128L-3 124.3L1.4 123.4L2.6 119.7L6 117.9L9.3 120.1L12.4 121.6L13.8 124.8ZM5.8 131.2L6.2 124.8L23.7 128.8ZM7.9 129.3L4.1 126.7L18.3 109.7ZM8.9 127.1L3.1 128.9L1.9 115.4ZM7.9 128.8L4.1 127.2L13.6 110.6ZM7.6 127.7L4.4 128.3L3 111.2ZM6.9 129.1L5.1 126.9L24.2 113.3ZM5.1 130.3L6.9 125.7L26.1 136.1ZM5.8 130.3L6.2 125.7L26.1 129.3ZM24.3 129a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0ZM18.8 107.6a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0ZM0.4 113.1a0.7 0.7 0 1 0 1.5 0a0.7 0.7 0 1 0 -1.5 0ZM13.4 108.3a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0ZM1.3 108.8a1.3 1.3 0 1 0 2.7 0a1.3 1.3 0 1 0 -2.7 0ZM24.3 111.7a1.9 1.9 0 1 0 3.7 0a1.9 1.9 0 1 0 -3.7 0ZM27.3 137.1a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0 -2.2 0ZM27.6 129.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0Z",
];

const dots = (n: number) => Array.from({ length: n }, (_, i) => <i key={i} />);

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
  const look = useMatch(store, (s) => radarLook(s.zombie));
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
      data-look={look === "day" ? undefined : look}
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
      {look === "torch" && (
        <>
          <i className={css.radarDark} />
          <i className={css.radarWarm} />
        </>
      )}
      {look === "zombie" && (
        <>
          <i className={css.radarVision} />
          <i className={css.radarScan} />
          <span className={css.radarMotes}>{dots(RADAR_MOTES)}</span>
        </>
      )}
      {look === "nemesis" && (
        <>
          <svg className={css.radarSplat} viewBox="0 0 140 140" aria-hidden="true">
            {SPLATTER.map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
          <span className={css.radarDrips}>{dots(RADAR_DRIPS)}</span>
        </>
      )}
      {(look === "zombie" || look === "nemesis") && <span className={css.radarGlitter}>{dots(RADAR_GLITTER)}</span>}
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
      {look === "nemesis" && <i className={css.radarBeat} />}
    </div>
  );
}
