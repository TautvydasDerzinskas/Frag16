// Poses a studio model: one 3×4 matrix per bone for a frame of a sequence, decoded the way the engine decodes it
// (run-length packed values per channel, Euler angles to quaternions, each bone on top of its parent).
import { ModelError, type StudioModel } from "./mdl";

/** Row-major 3×4: rotation in columns 0–2, position in column 3. */
export type Matrix = Float64Array;

export type PoseOptions = { sequence?: string; frame?: number; blend?: number };

/** The index of a sequence by name (case-insensitive), or -1. */
export function findSequence(model: StudioModel, name: string): number {
  const wanted = name.toLowerCase();
  return model.sequences.findIndex((s) => s.name.toLowerCase() === wanted);
}

/** One packed channel's value at a frame. Values come in runs: [valid, total] then `valid` values, the last repeated. */
function channelValue(view: DataView, at: number, frame: number): number {
  let offset = at;
  let k = frame;
  for (let guard = 0; ; guard++) {
    const valid = view.getUint8(offset),
      total = view.getUint8(offset + 1);
    if (total === 0 || guard > 4096) throw new ModelError("A packed animation never reaches its frame.");
    if (total > k) return view.getInt16(offset + (valid > k ? k + 1 : valid) * 2, true);
    k -= total;
    offset += (valid + 1) * 2;
  }
}

function quaternion(x: number, y: number, z: number): [number, number, number, number] {
  const sy = Math.sin(z / 2),
    cy = Math.cos(z / 2);
  const sp = Math.sin(y / 2),
    cp = Math.cos(y / 2);
  const sr = Math.sin(x / 2),
    cr = Math.cos(x / 2);
  return [
    sr * cp * cy - cr * sp * sy,
    cr * sp * cy + sr * cp * sy,
    cr * cp * sy - sr * sp * cy,
    cr * cp * cy + sr * sp * sy,
  ];
}

function local(q: [number, number, number, number], p: number[]): Matrix {
  const [x, y, z, w] = q;
  return Float64Array.of(
    1 - 2 * y * y - 2 * z * z,
    2 * x * y - 2 * w * z,
    2 * x * z + 2 * w * y,
    p[0]!,
    2 * x * y + 2 * w * z,
    1 - 2 * x * x - 2 * z * z,
    2 * y * z - 2 * w * x,
    p[1]!,
    2 * x * z - 2 * w * y,
    2 * y * z + 2 * w * x,
    1 - 2 * x * x - 2 * y * y,
    p[2]!,
  );
}

function concat(a: Matrix, b: Matrix): Matrix {
  const out = new Float64Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 4; j++) {
      out[i * 4 + j] =
        a[i * 4]! * b[j]! + a[i * 4 + 1]! * b[4 + j]! + a[i * 4 + 2]! * b[8 + j]! + (j === 3 ? a[i * 4 + 3]! : 0);
    }
  }
  return out;
}

/** A posed skeleton another model can follow, as a weapon held in a player's hand follows the player's bones. */
export type Skeleton = { names: string[]; matrices: Matrix[] };

/**
 * Bone matrices for a frame of a sequence (by name; the first sequence if absent or unknown). A sequence kept in a
 * companion file, which we don't load, poses the model in its bind pose instead. With `follow`, bones named like one
 * of its bones take that bone's matrix, the way the engine merges a held weapon's bones into its holder's.
 */
export function poseBones(
  model: StudioModel,
  { sequence, frame = 0, blend = 0 }: PoseOptions = {},
  follow?: Skeleton,
): Matrix[] {
  const index = sequence === undefined ? 0 : Math.max(findSequence(model, sequence), 0);
  const seq = model.sequences[index];
  const animated = seq !== undefined && seq.group === 0;
  const f = animated ? Math.min(Math.max(Math.trunc(frame), 0), Math.max(seq.frames - 1, 0)) : 0;
  const b = animated ? Math.min(Math.max(Math.trunc(blend), 0), Math.max(seq.blends - 1, 0)) : 0;
  const base = animated ? seq.anim + b * model.bones.length * 12 : 0;
  const out: Matrix[] = [];
  model.bones.forEach((bone, i) => {
    const values = bone.value.map((value, channel) => {
      if (!animated) return value;
      const offset = model.view.getUint16(base + i * 12 + channel * 2, true);
      return offset === 0 ? value : value + channelValue(model.view, base + i * 12 + offset, f) * bone.scale[channel]!;
    });
    const followed = follow?.matrices[follow.names.indexOf(bone.name)];
    const matrix = local(quaternion(values[3]!, values[4]!, values[5]!), values);
    out.push(followed ?? (bone.parent < 0 ? matrix : concat(out[bone.parent]!, matrix)));
  });
  return out;
}

/** A point moved by a bone matrix. */
export function transform(m: Matrix, x: number, y: number, z: number): [number, number, number] {
  return [
    m[0]! * x + m[1]! * y + m[2]! * z + m[3]!,
    m[4]! * x + m[5]! * y + m[6]! * z + m[7]!,
    m[8]! * x + m[9]! * y + m[10]! * z + m[11]!,
  ];
}

/** A direction turned by a bone matrix (no move). */
export function rotate(m: Matrix, x: number, y: number, z: number): [number, number, number] {
  return [m[0]! * x + m[1]! * y + m[2]! * z, m[4]! * x + m[5]! * y + m[6]! * z, m[8]! * x + m[9]! * y + m[10]! * z];
}
