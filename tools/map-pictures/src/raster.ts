// Draws a level's faces on the CPU: an orthographic view with a depth buffer, each pixel textured and lit by the
// map's own lightmaps.
import type { Camera } from "./camera";
import type { Face, Level } from "./level";
import type { Texture } from "./textures";
import { dot, type Vec3 } from "./vector";

/** Linear RGB per pixel (1 is the texture's own colour; lightmaps can brighten past it), and which pixels were drawn. */
export type Frame = { width: number; height: number; color: Float32Array; covered: Uint8Array };

/** A part of the view: [left, top, right, bottom] in map units across it, as viewBounds gives. */
export type Window = readonly [number, number, number, number];

/** What a face with no texture found shows. */
const UNTEXTURED = 0.55;

/** GoldSrc brightens lightmaps through its gamma table; this curve is close enough at a picture's size. */
export const brighten = (light: number): number => Math.min(1.6, Math.pow(light, 0.6) * 1.35);

/** Where the camera sees the level, with a margin: [left, top, right, bottom] in map units across the view. */
export function viewBounds(faces: readonly Face[], camera: Camera, margin = 0.02): Window {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const face of faces) {
    for (const p of face.points) {
      const x = dot(p, camera.right);
      const y = -dot(p, camera.up);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const pad = margin * Math.max(x1 - x0, y1 - y0);
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}

/** A point's texture coordinates on a face, in texels. */
const texel = (p: Vec3, axis: readonly number[]) => p[0] * axis[0]! + p[1] * axis[1]! + p[2] * axis[2]! + axis[3]!;

/** Writes a face's colour at texel (s, t) into pixel `i`; false where the texture is see-through. */
function shade(
  face: Face,
  texture: Texture | undefined,
  lighting: Uint8Array,
  s: number,
  t: number,
  color: Float32Array,
  i: number,
) {
  let r = UNTEXTURED;
  let g = UNTEXTURED;
  let b = UNTEXTURED;
  if (texture) {
    const u = ((Math.floor(s) % texture.width) + texture.width) % texture.width;
    const v = ((Math.floor(t) % texture.height) + texture.height) % texture.height;
    const index = texture.pixels[v * texture.width + u] ?? 0;
    // Fences and grates ({ textures): the last palette entry is a hole.
    if (index === 255 && face.texture.startsWith("{")) return false;
    r = (texture.palette[index * 3] ?? 0) / 255;
    g = (texture.palette[index * 3 + 1] ?? 0) / 255;
    b = (texture.palette[index * 3 + 2] ?? 0) / 255;
  }
  const light = face.light;
  if (light) {
    // Bilinear between the four nearest luxels. (No closures here: this runs for every pixel drawn.)
    const fs = Math.min(Math.max(s / 16 - light.s0, 0), light.width - 1);
    const ft = Math.min(Math.max(t / 16 - light.t0, 0), light.height - 1);
    const i0 = Math.floor(fs);
    const j0 = Math.floor(ft);
    const i1 = Math.min(i0 + 1, light.width - 1);
    const j1 = Math.min(j0 + 1, light.height - 1);
    const a = fs - i0;
    const c = ft - j0;
    const p00 = light.offset + (j0 * light.width + i0) * 3;
    const p10 = light.offset + (j0 * light.width + i1) * 3;
    const p01 = light.offset + (j1 * light.width + i0) * 3;
    const p11 = light.offset + (j1 * light.width + i1) * 3;
    const w00 = ((1 - a) * (1 - c)) / 255;
    const w10 = (a * (1 - c)) / 255;
    const w01 = ((1 - a) * c) / 255;
    const w11 = (a * c) / 255;
    r *= brighten(
      (lighting[p00] ?? 0) * w00 + (lighting[p10] ?? 0) * w10 + (lighting[p01] ?? 0) * w01 + (lighting[p11] ?? 0) * w11,
    );
    g *= brighten(
      (lighting[p00 + 1] ?? 0) * w00 +
        (lighting[p10 + 1] ?? 0) * w10 +
        (lighting[p01 + 1] ?? 0) * w01 +
        (lighting[p11 + 1] ?? 0) * w11,
    );
    b *= brighten(
      (lighting[p00 + 2] ?? 0) * w00 +
        (lighting[p10 + 2] ?? 0) * w10 +
        (lighting[p01 + 2] ?? 0) * w01 +
        (lighting[p11 + 2] ?? 0) * w11,
    );
  }
  color[i * 3] = r;
  color[i * 3 + 1] = g;
  color[i * 3 + 2] = b;
  return true;
}

/**
 * The level as `camera` sees it, `width` pixels across and as tall as the view needs: all of it, or only `window`
 * (a picture drawn in tiles).
 */
export function rasterize(
  level: Level,
  textures: ReadonlyMap<string, Texture>,
  camera: Camera,
  width: number,
  window: Window = viewBounds(level.faces, camera),
): Frame {
  const [left, top, right, bottom] = window;
  const scale = width / (right - left);
  const height = Math.max(1, Math.ceil((bottom - top) * scale));
  const color = new Float32Array(width * height * 3);
  const depth = new Float32Array(width * height).fill(-Infinity);
  const covered = new Uint8Array(width * height);

  for (const face of level.faces) {
    if (dot(face.normal, camera.forward) >= -0.02) continue; // facing away from the camera
    const texture = textures.get(face.texture);
    const screen = face.points.map(
      (p) =>
        [(dot(p, camera.right) - left) * scale, (-dot(p, camera.up) - top) * scale, -dot(p, camera.forward)] as const,
    );
    // Texture coordinates are affine across a face, so they interpolate like depth does.
    const st = face.points.map((p) => [texel(p, face.axes.s), texel(p, face.axes.t)] as const);
    const A = screen[0];
    const TA = st[0];
    if (!A || !TA) continue;
    // A fan of triangles from the first point.
    for (let k = 1; k + 1 < screen.length; k++) {
      const B = screen[k]!;
      const C = screen[k + 1]!;
      const TB = st[k]!;
      const TC = st[k + 1]!;
      const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(area) < 1e-9) continue;
      const minX = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0])));
      const maxX = Math.min(width - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
      const minY = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1])));
      const maxY = Math.min(height - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
      for (let y = minY; y <= maxY; y++) {
        const py = y + 0.5;
        for (let x = minX; x <= maxX; x++) {
          const px = x + 0.5;
          const w0 = ((B[0] - px) * (C[1] - py) - (B[1] - py) * (C[0] - px)) / area;
          const w1 = ((C[0] - px) * (A[1] - py) - (C[1] - py) * (A[0] - px)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
          const z = w0 * A[2] + w1 * B[2] + w2 * C[2];
          const i = y * width + x;
          if (z <= depth[i]!) continue;
          const s = w0 * TA[0] + w1 * TB[0] + w2 * TC[0];
          const t = w0 * TA[1] + w1 * TB[1] + w2 * TC[1];
          if (!shade(face, texture, level.lighting, s, t, color, i)) continue;
          depth[i] = z;
          covered[i] = 1;
        }
      }
    }
  }
  return { width, height, color, covered };
}
