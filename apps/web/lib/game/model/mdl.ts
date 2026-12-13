// Reads Half-Life studio models (.mdl, version 10): bones, sequences, meshes and their 8-bit textures. It reads enough
// to draw a still picture of a model for our screens (picture.ts), not to animate one. Models come from game servers,
// so every count and offset is checked: a broken or hostile file throws instead of reading out of bounds or looping.

export type Bone = { name: string; parent: number; value: readonly number[]; scale: readonly number[] };

export type Sequence = {
  name: string;
  frames: number;
  /** Poses blended by a controller; CS player models aim up and down this way, 9 blends from up to down. */
  blends: number;
  /** Byte offset of the first blend's animation block, in the model file. */
  anim: number;
  /** Sequence group: 0 is in this file, any other lives in a companion file we don't read. */
  group: number;
};

/** Texture flags we draw: chrome (shiny, mapped from normals), fullbright, additive, and masked (palette index 255 is
 * see-through). */
export const TextureFlag = { Chrome: 2, Fullbright: 4, Additive: 0x20, Masked: 0x40 } as const;

export type Texture = {
  name: string;
  flags: number;
  width: number;
  height: number;
  pixels: Uint8Array;
  palette: Uint8Array;
};

/** Triangles as corners of four numbers: vertex index, normal index, s and t (in texels). */
export type Mesh = { skin: number; corners: Int16Array };

export type Submodel = {
  name: string;
  vertices: Float32Array;
  vertexBones: Uint8Array;
  normals: Float32Array;
  normalBones: Uint8Array;
  meshes: Mesh[];
};

export type BodyPart = { name: string; models: Submodel[] };

export type StudioModel = {
  name: string;
  bones: Bone[];
  sequences: Sequence[];
  textures: Texture[];
  /** Skin families: each maps a mesh's skin reference to a texture index. */
  skins: number[][];
  bodyParts: BodyPart[];
  /** The file, for reading animation frames on demand. */
  view: DataView;
};

const HEADER = 244;
const BONE = 112;
const SEQUENCE = 176;
const TEXTURE = 80;
const BODY_PART = 76;
const SUBMODEL = 112;
const MESH = 20;

// Generous caps over what the engine itself accepts, so a real model always fits and a hostile one can't make us
// allocate or loop without end.
const LIMITS = {
  bones: 128,
  sequences: 2048,
  textures: 128,
  families: 64,
  skinRefs: 128,
  bodyParts: 32,
  models: 32,
  meshes: 256,
  vertices: 32768,
  textureSide: 1024,
  corners: 600_000,
} as const;

export class ModelError extends Error {}

/** Throws unless count items of size bytes, starting at offset, lie inside the file. */
function span(view: DataView, offset: number, count: number, size: number, cap: number, what: string): void {
  if (!Number.isInteger(count) || count < 0 || count > cap) throw new ModelError(`Bad ${what} count: ${count}.`);
  if (count && (offset < 0 || offset + count * size > view.byteLength))
    throw new ModelError(`${what} lie outside the file.`);
}

function text(view: DataView, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    const c = view.getUint8(offset + i);
    if (c === 0) break;
    out += String.fromCharCode(c);
  }
  return out;
}

function floats(view: DataView, offset: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => view.getFloat32(offset + i * 4, true));
}

/** Parses a studio model; throws ModelError (or RangeError) if the file is not one we can read. */
export function parseModel(bytes: Uint8Array): StudioModel {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < HEADER || text(view, 0, 4) !== "IDST") throw new ModelError("Not a studio model.");
  if (view.getInt32(4, true) !== 10) throw new ModelError("Only version 10 studio models are supported.");
  const int = (offset: number) => view.getInt32(offset, true);

  const boneCount = int(140),
    boneAt = int(144);
  span(view, boneAt, boneCount, BONE, LIMITS.bones, "bone");
  const bones: Bone[] = [];
  for (let i = 0; i < boneCount; i++) {
    const at = boneAt + i * BONE;
    const parent = int(at + 32);
    if (parent >= i || parent < -1) throw new ModelError(`Bone ${i} has a bad parent.`);
    bones.push({ name: text(view, at, 32), parent, value: floats(view, at + 64, 6), scale: floats(view, at + 88, 6) });
  }

  const sequenceCount = int(164),
    sequenceAt = int(168);
  span(view, sequenceAt, sequenceCount, SEQUENCE, LIMITS.sequences, "sequence");
  const sequences: Sequence[] = [];
  for (let i = 0; i < sequenceCount; i++) {
    const at = sequenceAt + i * SEQUENCE;
    const sequence = {
      name: text(view, at, 32),
      frames: int(at + 56),
      blends: int(at + 120),
      anim: int(at + 124),
      group: int(at + 156),
    };
    // The animation block (6 offsets per bone, per blend) must be in this file; what it points at is checked on read.
    if (sequence.group === 0)
      span(view, sequence.anim, Math.max(sequence.blends, 1), boneCount * 12, 64, "animation block");
    sequences.push(sequence);
  }

  const textureCount = int(180),
    textureAt = int(184);
  span(view, textureAt, textureCount, TEXTURE, LIMITS.textures, "texture");
  const textures: Texture[] = [];
  for (let i = 0; i < textureCount; i++) {
    const at = textureAt + i * TEXTURE;
    const width = int(at + 68),
      height = int(at + 72),
      data = int(at + 76);
    if (width < 1 || height < 1 || width > LIMITS.textureSide || height > LIMITS.textureSide)
      throw new ModelError(`Texture ${i} has a bad size.`);
    span(view, data, width * height + 768, 1, Infinity, "texture pixels");
    textures.push({
      name: text(view, at, 64),
      flags: int(at + 64),
      width,
      height,
      pixels: bytes.subarray(data, data + width * height),
      palette: bytes.subarray(data + width * height, data + width * height + 768),
    });
  }

  const refs = int(192),
    families = int(196),
    skinAt = int(200);
  if (!Number.isInteger(refs) || refs < 0 || refs > LIMITS.skinRefs)
    throw new ModelError(`Bad skin reference count: ${refs}.`);
  span(view, skinAt, families, refs * 2, LIMITS.families, "skin family");
  const skins = Array.from({ length: families }, (_, f) =>
    Array.from({ length: refs }, (_, r) => view.getInt16(skinAt + (f * refs + r) * 2, true)),
  );

  const partCount = int(204),
    partAt = int(208);
  span(view, partAt, partCount, BODY_PART, LIMITS.bodyParts, "body part");
  let corners = 0;
  const bodyParts: BodyPart[] = [];
  for (let p = 0; p < partCount; p++) {
    const at = partAt + p * BODY_PART;
    const modelCount = int(at + 64),
      modelAt = int(at + 72);
    span(view, modelAt, modelCount, SUBMODEL, LIMITS.models, "submodel");
    const models: Submodel[] = [];
    for (let m = 0; m < modelCount; m++) {
      const mAt = modelAt + m * SUBMODEL;
      const vertexCount = int(mAt + 80),
        normalCount = int(mAt + 92);
      const vertexBoneAt = int(mAt + 84),
        vertexAt = int(mAt + 88),
        normalBoneAt = int(mAt + 96),
        normalAt = int(mAt + 100);
      span(view, vertexBoneAt, vertexCount, 1, LIMITS.vertices, "vertex bone");
      span(view, vertexAt, vertexCount, 12, LIMITS.vertices, "vertex");
      span(view, normalBoneAt, normalCount, 1, LIMITS.vertices, "normal bone");
      span(view, normalAt, normalCount, 12, LIMITS.vertices, "normal");
      const vertexBones = bytes.slice(vertexBoneAt, vertexBoneAt + vertexCount);
      const normalBones = bytes.slice(normalBoneAt, normalBoneAt + normalCount);
      if (vertexBones.some((b) => b >= boneCount) || normalBones.some((b) => b >= boneCount)) {
        throw new ModelError(`Submodel ${m} uses a bone the model lacks.`);
      }
      const meshCount = int(mAt + 72),
        meshAt = int(mAt + 76);
      span(view, meshAt, meshCount, MESH, LIMITS.meshes, "mesh");
      const meshes: Mesh[] = [];
      for (let k = 0; k < meshCount; k++) {
        const kAt = meshAt + k * MESH;
        const list = triangles(view, int(kAt + 4), vertexCount, normalCount, LIMITS.corners - corners);
        corners += list.length / 4;
        meshes.push({ skin: int(kAt + 8), corners: list });
      }
      models.push({
        name: text(view, mAt, 64),
        vertexBones,
        normalBones,
        meshes,
        vertices: new Float32Array(floats(view, vertexAt, vertexCount * 3)),
        normals: new Float32Array(floats(view, normalAt, normalCount * 3)),
      });
    }
    bodyParts.push({ name: text(view, at, 64), models });
  }
  return { name: text(view, 8, 64), bones, sequences, textures, skins, bodyParts, view };
}

/**
 * Turns a mesh's triangle commands (strips and fans of corners, ended by a zero count) into a flat list of
 * triangles, three corners each.
 */
function triangles(view: DataView, at: number, vertexCount: number, normalCount: number, room: number): Int16Array {
  const out: number[] = [];
  let offset = at;
  for (;;) {
    let count = view.getInt16(offset, true);
    offset += 2;
    if (count === 0) break;
    const fan = count < 0;
    count = Math.abs(count);
    const strip: number[][] = [];
    for (let i = 0; i < count; i++, offset += 8) {
      const corner = [0, 2, 4, 6].map((d) => view.getInt16(offset + d, true));
      if (corner[0]! < 0 || corner[0]! >= vertexCount || corner[1]! < 0 || corner[1]! >= normalCount) {
        throw new ModelError("A triangle uses a vertex the model lacks.");
      }
      strip.push(corner);
      if (i < 2) continue;
      // Strips flip every other triangle to keep one winding; fans pivot on their first corner.
      const tri = fan
        ? [strip[0], strip[i - 1], strip[i]]
        : i % 2
          ? [strip[i - 1], strip[i - 2], strip[i]]
          : [strip[i - 2], strip[i - 1], strip[i]];
      for (const c of tri) out.push(...c!);
      if (out.length / 4 > room) throw new ModelError("The model has too many triangles.");
    }
  }
  return Int16Array.from(out);
}
