// An orthographic camera looking down at the map at an angle, and the turn that best fills a picture's frame.
import { cross, dot, normalize, type Vec3 } from "./vector";

export type Camera = { forward: Vec3; right: Vec3; up: Vec3 };

const DEG = Math.PI / 180;

/** Looking towards `yaw` (degrees anticlockwise from east), `pitch` degrees below the horizon (90: straight down). */
export function angledCamera(yaw: number, pitch: number): Camera {
  const y = yaw * DEG;
  const p = pitch * DEG;
  const forward: Vec3 = [Math.cos(y) * Math.cos(p), Math.sin(y) * Math.cos(p), -Math.sin(p)];
  const side = cross(forward, [0, 0, 1]);
  // Straight down there's no horizon to square up to; the yaw still says which way is up.
  const right = Math.hypot(...side) > 1e-6 ? normalize(side) : ([Math.sin(y), -Math.cos(y), 0] as const);
  return { forward, right, up: cross(right, forward) };
}

/** How much of a frame of this aspect (width / height) a picture of that aspect fills, from 0 to 1. */
export const fill = (picture: number, frame: number): number => Math.min(picture / frame, frame / picture);

/**
 * The yaw, in `step`-degree turns, at which the points seen at `pitch` best fill a frame of `aspect`. A turn must
 * fill noticeably more to win, so near-ties go to the smallest yaw.
 */
export function bestYaw(points: readonly Vec3[], pitch: number, aspect: number, step = 15): number {
  let best = 0;
  let bestFill = -1;
  for (let yaw = 0; yaw < 360; yaw += step) {
    const { right, up } = angledCamera(yaw, pitch);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of points) {
      const x = dot(p, right);
      const y = dot(p, up);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const f = y1 > y0 ? fill((x1 - x0) / (y1 - y0), aspect) : 0;
    if (f > bestFill + 0.02) {
      bestFill = f;
      best = yaw;
    }
  }
  return best;
}
