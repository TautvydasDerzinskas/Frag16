// Draws a still picture of a studio model for our screens (class cards, role portraits): poses it, turns it to face
// the viewer, and fills its textured triangles into an RGBA image with a depth buffer. It runs on the CPU, so it needs
// no WebGL context beside the engine's and can be tested in Node. Pictures are small, so it stays fast.
import { type StudioModel, TextureFlag } from "./mdl";
import { type Matrix, poseBones, rotate, transform } from "./pose";

export type Look = {
  width: number;
  height: number;
  /** Sequence to pose in (default: the first). CS player models: "ref_aim_knife", "ref_aim_m249", "idle1"… */
  sequence?: string;
  frame?: number;
  /** For sequences aimed with blends: CS player models have 9, from aiming up (0) to down (8); 4 is level. */
  blend?: number;
  /** Degrees the model turns to its own left, so the viewer sees its right side (default 25). */
  yaw?: number;
  /** "full" fits the whole model; "bust" fits its top part and cuts it at the bottom edge. */
  crop?: "full" | "bust";
};

export type Picture = { width: number; height: number; data: Uint8ClampedArray };

/** Each output pixel averages SS×SS samples, for smooth edges. */
const SS = 2;
const PAD = 0.06;
/** Share of the model's height a bust shows. */
const BUST = 0.42;
const MAX_SIDE = 1024;
/** Light from the viewer's upper left, and how much it adds to the ambient light. */
const LIGHT = normalize([0.75, -0.45, 0.5]);
const AMBIENT = 0.5;
const DIFFUSE = 0.7;

function normalize(v: number[]): [number, number, number] {
  const length = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
  return [v[0]! / length, v[1]! / length, v[2]! / length];
}

type Corner = { x: number; y: number; z: number; s: number; t: number; light: number };

/**
 * Draws the model, and `held` (a weapon's player model, like p_m249.mdl) in its hands. A model without triangles gives
 * a clear picture.
 */
export function drawModel(model: StudioModel, look: Look, held?: StudioModel): Picture {
  const width = Math.min(Math.max(Math.round(look.width), 1), MAX_SIDE);
  const height = Math.min(Math.max(Math.round(look.height), 1), MAX_SIDE);
  const W = width * SS,
    H = height * SS;
  const bones = poseBones(model, { sequence: look.sequence, frame: look.frame, blend: look.blend });
  const yaw = ((look.yaw ?? 25) * Math.PI) / 180;
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  // The model faces +X with +Z up; the viewer looks back along -X, so the model's +Y is the viewer's right.
  const view = ([x, y, z]: [number, number, number]): [number, number, number] => [
    x * cos - y * sin,
    x * sin + y * cos,
    z,
  ];

  const skeletons: [StudioModel, Matrix[]][] = [[model, bones]];
  if (held) skeletons.push([held, poseBones(held, {}, { names: model.bones.map((b) => b.name), matrices: bones })]);
  const posed = skeletons
    .flatMap(([owner, matrices]) =>
      owner.bodyParts
        .map((part) => part.models[0])
        .filter((m) => m !== undefined)
        .map((m) => ({ owner, m, matrices })),
    )
    .map(({ owner, m, matrices: bones }) => {
      const points: [number, number, number][] = [];
      for (let i = 0; i < m.vertexBones.length; i++) {
        points.push(
          view(
            transform(bones[m.vertexBones[i]!]!, m.vertices[i * 3]!, m.vertices[i * 3 + 1]!, m.vertices[i * 3 + 2]!),
          ),
        );
      }
      const normals: [number, number, number][] = [];
      for (let i = 0; i < m.normalBones.length; i++) {
        normals.push(
          normalize(
            view(rotate(bones[m.normalBones[i]!]!, m.normals[i * 3]!, m.normals[i * 3 + 1]!, m.normals[i * 3 + 2]!)),
          ),
        );
      }
      return { owner, model: m, points, normals };
    });

  // Fit the holder (not what it holds): the band of heights shown, then the sideways extent of its points in that band.
  const used: [number, number, number][] = [];
  for (const p of posed) {
    if (p.owner !== model) continue;
    for (const mesh of p.model.meshes)
      for (let c = 0; c < mesh.corners.length; c += 4) used.push(p.points[mesh.corners[c]!]!);
  }
  const color = new Uint8ClampedArray(W * H * 4);
  if (used.length) {
    let top = -Infinity,
      bottom = Infinity;
    for (const p of used) {
      top = Math.max(top, p[2]);
      bottom = Math.min(bottom, p[2]);
    }
    const low = look.crop === "bust" ? top - (top - bottom) * BUST : bottom;
    let left = Infinity,
      right = -Infinity;
    for (const p of used)
      if (p[2] >= low) {
        left = Math.min(left, p[1]);
        right = Math.max(right, p[1]);
      }
    const scale = Math.min(
      (W * (1 - 2 * PAD)) / Math.max(right - left, 1e-6),
      (H * (look.crop === "bust" ? 1 - PAD : 1 - 2 * PAD)) / Math.max(top - low, 1e-6),
    );
    const offsetX = W / 2 - ((left + right) / 2) * scale;
    const offsetY = look.crop === "bust" ? H * PAD + top * scale : H / 2 + ((top + low) / 2) * scale;
    const depth = new Float32Array(W * H).fill(-Infinity);
    for (const { owner, model: m, points, normals } of posed) {
      for (const mesh of m.meshes) {
        const texture = owner.textures[owner.skins[0]?.[mesh.skin] ?? mesh.skin];
        if (!texture) continue;
        const chrome = (texture.flags & TextureFlag.Chrome) !== 0;
        const fullbright = (texture.flags & TextureFlag.Fullbright) !== 0;
        const corner = (c: number): Corner => {
          const [x, y, z] = points[mesh.corners[c * 4]!]!;
          const n = normals[mesh.corners[c * 4 + 1]!]!;
          const shade = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2];
          return {
            x: offsetX + y * scale,
            y: offsetY - z * scale,
            z: x,
            // Chrome maps the texture from the normal as seen by the viewer, so it shines the same from any side.
            s: chrome ? (n[1] * 0.5 + 0.5) * texture.width : mesh.corners[c * 4 + 2]!,
            t: chrome ? (0.5 - n[2] * 0.5) * texture.height : mesh.corners[c * 4 + 3]!,
            light: fullbright ? 1 : AMBIENT + DIFFUSE * Math.max(shade, 0),
          };
        };
        for (let c = 0; c < mesh.corners.length / 4; c += 3) {
          fill(corner(c), corner(c + 1), corner(c + 2), texture, color, depth, W, H);
        }
      }
    }
  }
  return downsample(color, W, width, height);
}

type Tex = StudioModel["textures"][number];

function fill(
  a: Corner,
  b: Corner,
  c: Corner,
  texture: Tex,
  color: Uint8ClampedArray,
  depth: Float32Array,
  W: number,
  H: number,
) {
  const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  if (Math.abs(area) < 1e-9) return;
  const minX = Math.max(Math.floor(Math.min(a.x, b.x, c.x)), 0),
    maxX = Math.min(Math.ceil(Math.max(a.x, b.x, c.x)), W - 1);
  const minY = Math.max(Math.floor(Math.min(a.y, b.y, c.y)), 0),
    maxY = Math.min(Math.ceil(Math.max(a.y, b.y, c.y)), H - 1);
  const masked = (texture.flags & TextureFlag.Masked) !== 0;
  const additive = (texture.flags & TextureFlag.Additive) !== 0;
  const { width: tw, height: th, pixels, palette } = texture;
  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const x = px + 0.5,
        y = py + 0.5;
      // Barycentric weights; both windings are drawn, since the depth buffer hides the far side.
      const wa = ((b.x - x) * (c.y - y) - (b.y - y) * (c.x - x)) / area;
      const wb = ((c.x - x) * (a.y - y) - (c.y - y) * (a.x - x)) / area;
      const wc = 1 - wa - wb;
      if (wa < 0 || wb < 0 || wc < 0) continue;
      const i = py * W + px;
      const z = wa * a.z + wb * b.z + wc * c.z;
      if (z <= depth[i]!) continue;
      const s = Math.min(Math.max(Math.floor(wa * a.s + wb * b.s + wc * c.s), 0), tw - 1);
      const t = Math.min(Math.max(Math.floor(wa * a.t + wb * b.t + wc * c.t), 0), th - 1);
      const index = pixels[t * tw + s]!;
      if (masked && index === 255) continue;
      const light = wa * a.light + wb * b.light + wc * c.light;
      const o = i * 4;
      for (let k = 0; k < 3; k++) {
        const value = palette[index * 3 + k]! * light;
        color[o + k] = additive ? color[o + k]! + value : value;
      }
      if (additive) continue;
      color[o + 3] = 255;
      depth[i] = z;
    }
  }
}

/** Averages SS×SS samples per pixel, weighting colour by coverage so edges don't darken. */
function downsample(color: Uint8ClampedArray, W: number, width: number, height: number): Picture {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const o = ((y * SS + sy) * W + x * SS + sx) * 4;
          const alpha = color[o + 3]! / 255;
          r += color[o]! * alpha;
          g += color[o + 1]! * alpha;
          b += color[o + 2]! * alpha;
          a += alpha;
        }
      }
      const o = (y * width + x) * 4;
      if (a > 0) {
        data[o] = r / a;
        data[o + 1] = g / a;
        data[o + 2] = b / a;
      }
      data[o + 3] = (a / (SS * SS)) * 255;
    }
  }
  return { width, height, data };
}
