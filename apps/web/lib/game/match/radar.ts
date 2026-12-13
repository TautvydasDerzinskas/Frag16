// The HUD's radar (design/hud-fps.html, drawn in its frames): teammates from the server's Radar messages and, for
// terrorists, the bomb, turned and moved with the camera (engine/view). Pure, so it is unit tested.
import type { View } from "../engine/view";

export type Point = { x: number; y: number; z: number };
/** A teammate's mark: it glides from where it was drawn to where the server last said, over GLIDE_MS. */
export type RadarMark = { from: Point; to: Point; at: number };
/** The bomb as the server last showed it: dropped, or planted. */
export type RadarBomb = Point & { planted: boolean };
export type Radar = { marks: Readonly<Record<number, RadarMark>>; bomb: RadarBomb | null };

export const EMPTY_RADAR: Radar = { marks: {}, bomb: null };
/** Game units from the centre to the radar's side: cs16-client draws 0.032 px a unit on its 128 px radar, 2,000. */
export const RADAR_RANGE = 2000;
/** A teammate this much higher or lower shows as an arrow up or down instead of a dot, as in the game's radar. */
export const LEVEL_UNITS = 128;
/** The server sends a moving teammate's position once a second (ReGameDLL's m_tmNextRadarUpdate); marks glide. */
export const GLIDE_MS = 1000;

/** ReGameDLL sends 0, 0, 0 where there's nothing to show: everyone on free-for-all, the bomb to hide the clock. */
const nowhere = (p: Point) => p.x === 0 && p.y === 0 && p.z === 0;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where a mark is drawn at `now`. */
export function markAt(mark: RadarMark, now: number): Point {
  const t = Math.min(1, Math.max(0, (now - mark.at) / GLIDE_MS));
  return { x: lerp(mark.from.x, mark.to.x, t), y: lerp(mark.from.y, mark.to.y, t), z: lerp(mark.from.z, mark.to.z, t) };
}

/** A teammate's position from a Radar message: a new mark starts there, a known one glides on from where it is. */
export function withMark(radar: Radar, player: number, to: Point, now: number): Radar {
  if (nowhere(to)) return radar;
  const before = radar.marks[player];
  const from = before ? markAt(before, now) : to;
  return { ...radar, marks: { ...radar.marks, [player]: { from, to, at: now } } };
}

/** A teammate off the radar: dead, or on another team now. */
export function withoutMark(radar: Radar, player: number): Radar {
  if (!radar.marks[player]) return radar;
  const { [player]: _gone, ...marks } = radar.marks;
  return { ...radar, marks };
}

/** The bomb where BombDrop put it, or gone (null) once picked up, defused or blown. */
export function withBomb(radar: Radar, bomb: RadarBomb | null): Radar {
  if (bomb && nowhere(bomb)) return radar;
  if (!bomb && !radar.bomb) return radar;
  return { ...radar, bomb };
}

export type RadarSpot = {
  /** From the radar's centre to its sides, -1 to 1: across (right is +) and down (behind is +). */
  x: number;
  y: number;
  /** Farther than the radar reaches: drawn on its side, towards where it is. */
  edge: boolean;
  level: "above" | "level" | "below";
};

/**
 * Where a point shows on the radar for a camera at `view`. The radar turns with the camera: what it faces is up. The
 * radar is square, so a point beyond RADAR_RANGE on either axis is drawn on the nearest side.
 */
export function radarSpot(view: View, p: Point): RadarSpot {
  const dx = p.x - view.x;
  const dy = p.y - view.y;
  const yaw = (view.yaw * Math.PI) / 180;
  const ahead = dx * Math.cos(yaw) + dy * Math.sin(yaw);
  const right = dx * Math.sin(yaw) - dy * Math.cos(yaw);
  let x = right / RADAR_RANGE;
  let y = -ahead / RADAR_RANGE;
  const far = Math.max(Math.abs(x), Math.abs(y));
  if (far > 1) {
    x /= far;
    y /= far;
  }
  const dz = p.z - view.z;
  return { x, y, edge: far > 1, level: dz > LEVEL_UNITS ? "above" : dz < -LEVEL_UNITS ? "below" : "level" };
}
