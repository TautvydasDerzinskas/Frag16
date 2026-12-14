// The HUD's radar (design/hud-radar-map.html, B for size, look and marks): teammates from the server's Radar messages
// and, for terrorists, the bomb, over a picture of the map (@frag16/protocol/radar), all turned and moved with the
// camera (engine/view). A map without a picture gets a survey grid fixed to the map instead, and the bomb's end shows
// where it was planted (design/radar-extras.html, 1A and 3C). On Zombie Plague it goes dark with the map, and green or
// bloody for its zombies (design/radar-zombie.html, 1B and 2D). Pure, so it is unit tested.
import { type RadarPlacement, radarPixel } from "@frag16/protocol/radar";
import type { View } from "../engine/view";
import { isZombie, type Zombie } from "./zombie";

export type Point = { x: number; y: number; z: number };
/** A teammate's mark: it glides from where it was drawn to where the server last said, over GLIDE_MS. */
export type RadarMark = { from: Point; to: Point; at: number };
/** The bomb as the server last showed it: dropped, or planted. */
export type RadarBomb = Point & { planted: boolean };
/** How the bomb's part of a round ended, where it was planted, and when. */
export type RadarBlast = Point & { kind: "exploded" | "defused"; at: number };
export type Radar = {
  marks: Readonly<Record<number, RadarMark>>;
  bomb: RadarBomb | null;
  /**
   * Where the bomb was last planted. The plant goes to everyone (the game shows it to terrorists alone), and it stays
   * once the bomb leaves the radar, for its end.
   */
  planted: Point | null;
  /** The bomb blown or defused this round; until the next life clears the radar. */
  blast: RadarBlast | null;
};

export const EMPTY_RADAR: Radar = { marks: {}, bomb: null, planted: null, blast: null };
/**
 * Map units from the centre to the radar's side. The game's own radar reaches 2,000; under a picture of the map that
 * shows it too small to read, so ours reaches less, over a bigger square (RADAR_SIDE). The map is drawn at the scale
 * design/hud-radar-map.html chose (B: 1,500 units over 168 pixels), on the smaller square players asked for after.
 */
export const RADAR_RANGE = 1230;
/** The radar's side, and the margin marks keep from it, in the HUD's designed pixels, as .radar has them. */
export const RADAR_SIDE = 140;
export const RADAR_MARGIN = 7;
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
  const planted = bomb?.planted ? { x: bomb.x, y: bomb.y, z: bomb.z } : radar.planted;
  return { ...radar, bomb, planted };
}

/** The round ended with the bomb blown or defused: its end shows where it was planted, if the client heard where. */
export function withBlast(radar: Radar, kind: RadarBlast["kind"], now: number): Radar {
  return radar.planted ? { ...radar, blast: { ...radar.planted, kind, at: now } } : radar;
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
  const { ahead, right } = facing(view, p);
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

/** How far `p` is ahead of the camera and to its right, in map units. */
function facing(view: View, p: { x: number; y: number }): { ahead: number; right: number } {
  const dx = p.x - view.x;
  const dy = p.y - view.y;
  const yaw = (view.yaw * Math.PI) / 180;
  return { ahead: dx * Math.cos(yaw) + dy * Math.sin(yaw), right: dx * Math.sin(yaw) - dy * Math.cos(yaw) };
}

/**
 * Pixels on the screen a map unit takes on a radar `side` pixels wide (as drawn: on a phone it is smaller than
 * RADAR_SIDE), and how far from the centre a point at RADAR_RANGE is drawn.
 */
export function radarScale(side: number): { reach: number; perUnit: number } {
  const reach = (side * (RADAR_SIDE / 2 - RADAR_MARGIN)) / RADAR_SIDE;
  return { reach, perUnit: reach / RADAR_RANGE };
}

/**
 * How the map's picture is drawn under a radar `side` pixels wide for a camera at `view`: its size on the screen, and
 * the transform (from its top left corner) that puts the camera's spot at the radar's centre and turns what it faces
 * up. The picture is north up, so facing north (yaw 90) leaves it unturned.
 */
export function radarMapView(
  view: View,
  picture: RadarPlacement,
  side: number,
): { width: number; height: number; angle: number; x: number; y: number; transform: string } {
  const { perUnit } = radarScale(side);
  const scale = picture.unitsPerPixel * perUnit; // screen pixels a picture pixel
  const { u, v } = radarPixel(picture, view.x, view.y);
  const angle = view.yaw - 90;
  const x = -u * scale;
  const y = -v * scale;
  const px = (n: number) => `${Math.round(n * 100) / 100}px`;
  const half = px(side / 2);
  return {
    width: picture.width * scale,
    height: picture.height * scale,
    angle,
    x,
    y,
    transform: `translate(${half}, ${half}) rotate(${Math.round(angle * 100) / 100}deg) translate(${px(x)}, ${px(y)})`,
  };
}

/**
 * Where `p` is drawn on a radar `side` pixels wide, in pixels from its centre (right and down are +), wherever it is:
 * not kept inside the radar as the marks are, for what is drawn around a spot, like the bomb's blast.
 */
export function radarOffset(view: View, p: { x: number; y: number }, side: number): { x: number; y: number } {
  const { ahead, right } = facing(view, p);
  const { perUnit } = radarScale(side);
  return { x: right * perUnit, y: -ahead * perUnit };
}

/** Map units between the survey grid's lines, and between its brighter ones. */
export const GRID_UNITS = 256;
export const GRID_MAJOR_UNITS = 1024;

/**
 * The survey grid a map without a picture gets: lines GRID_UNITS apart, fixed to the map, so it moves and turns under
 * the camera as a picture would. It is a square of whole GRID_MAJOR_UNITS cells around the camera, large enough to
 * cover the radar's corners however it turns, and moved within one cell: the transform alone changes as the camera
 * moves. `cell` and `major` are its lines' spacing in pixels.
 */
export function radarGridView(
  view: View,
  side: number,
): { size: number; cell: number; major: number; transform: string } {
  const { perUnit } = radarScale(side);
  const major = GRID_MAJOR_UNITS * perUnit;
  // Whole cells from the camera's cell to each side of the square: past half the radar's diagonal.
  const n = Math.ceil((side * Math.SQRT1_2) / major);
  const mod = (a: number) => ((a % GRID_MAJOR_UNITS) + GRID_MAJOR_UNITS) % GRID_MAJOR_UNITS;
  // The camera's spot on the square, from its top left corner, which lies on a line: north up, so y grows south.
  const u = (n * GRID_MAJOR_UNITS + mod(view.x)) * perUnit;
  const v = ((n + 1) * GRID_MAJOR_UNITS - mod(view.y)) * perUnit;
  const px = (k: number) => `${Math.round(k * 100) / 100}px`;
  const half = px(side / 2);
  return {
    size: (2 * n + 1) * major,
    cell: GRID_UNITS * perUnit,
    major,
    transform: `translate(${half}, ${half}) rotate(${Math.round((view.yaw - 90) * 100) / 100}deg) translate(${px(-u)}, ${px(-v)})`,
  };
}

/**
 * Where north lies on the rim of a radar `side` pixels wide, `inset` pixels in from its sides: pixels from its centre,
 * for the N a map without a picture shows there.
 */
export function radarNorth(view: View, side: number, inset: number): { x: number; y: number } {
  const turn = ((view.yaw - 90) * Math.PI) / 180;
  const x = Math.sin(turn);
  const y = -Math.cos(turn);
  const reach = (side / 2 - inset) / Math.max(Math.abs(x), Math.abs(y));
  return { x: x * reach, y: y * reach };
}

/** How far the bomb's blast reaches, as the game has it by default (a map's info_map_parameters can change it). */
export const BLAST_UNITS = 500;
/** How long the blast's bloom plays: a radar drawn later, after a respawn, shows the scorch and the heat alone. */
export const BLAST_PLAYS_MS = 2500;

/**
 * How the radar looks (design/radar-zombie.html). Zombie Plague darkens every map, so on its servers the map's
 * picture, drawn in daylight, goes dark, lit by torchlight round the player (1B); a zombie sees it through its green
 * night vision, with glitter, and the nemesis through its red one, in blood (2D). Humans, the survivor, the dead and
 * spectators get the torchlight; every other server the picture as it is.
 */
export type RadarLook = "day" | "torch" | "zombie" | "nemesis";

export function radarLook(zombie: Pick<Zombie, "role"> | null): RadarLook {
  if (!zombie) return "day";
  if (zombie.role === "nemesis") return "nemesis";
  return isZombie(zombie.role) ? "zombie" : "torch";
}

/**
 * How many sparks twinkle over a zombie's or the nemesis's radar, motes rise over a zombie's, and drips run down the
 * nemesis's: Radar.tsx draws them, and its stylesheet places each.
 */
export const RADAR_GLITTER = 9;
export const RADAR_MOTES = 12;
export const RADAR_DRIPS = 3;
