// A GoldSrc map (BSP version 30) as the faces a picture draws: the world and the brush entities a player sees, with
// tool textures, triggers, zones and mappers' sealed-off credits left out.
import { readEntities } from "@frag16/content";
import { centre, type Vec3 } from "./vector";

/** Texture axes: s = dot(point, s) + s[3], and the same for t, in texels. */
export type TexAxes = { s: readonly [number, number, number, number]; t: readonly [number, number, number, number] };

/** Where a face's lightmap is in the lighting lump: `width` × `height` RGB luxels, 16 texels apart. */
export type Lightmap = { offset: number; width: number; height: number; s0: number; t0: number };

export type Face = {
  points: Vec3[];
  /** Facing out of the solid, towards whoever can see the face. */
  normal: Vec3;
  /** Lower case, as the textures are keyed. */
  texture: string;
  axes: TexAxes;
  /** None for a face drawn at full brightness. */
  light: Lightmap | null;
};

export type Level = {
  faces: Face[];
  /** RGB luxels the faces' lightmaps point into. */
  lighting: Uint8Array;
  entities: Record<string, string>[];
};

const LUMP = {
  planes: 1,
  textures: 2,
  vertices: 3,
  texinfo: 6,
  faces: 7,
  lighting: 8,
  edges: 12,
  surfedges: 13,
  models: 14,
};

/** Textures no one sees in the game: clip brushes, triggers, skies and the compile tools' markers. */
const TOOL_TEXTURE = /^(sky|aaatrigger|clip|origin|null|hint|skip|bevel|black_hidden)/;

/** Brush entities that are invisible in the game: triggers, buy and bomb zones, ladders and the like. */
const HIDDEN_ENTITY =
  /^(trigger_|func_buyzone|func_bomb_target|func_hostage_rescue|func_escapezone|func_vip_safetyzone|func_ladder|env_|info_|game_)/;

const latin1 = new TextDecoder("latin1");

function name16(buf: Uint8Array, at: number): string {
  return latin1
    .decode(buf.subarray(at, at + 16))
    .replace(/\0.*$/s, "")
    .toLowerCase();
}

/** The brush models a picture draws: the world (0) and each visible brush entity's. */
function drawnModels(entities: Record<string, string>[]): Set<number> {
  const models = new Set([0]);
  for (const entity of entities) {
    const model = /^\*(\d+)$/.exec(entity.model ?? "")?.[1];
    if (!model || HIDDEN_ENTITY.test(entity.classname ?? "")) continue;
    // A see-through render mode draws at the entity's amount, which, like every key a map leaves out, starts at 0.
    const faint = entity.rendermode && entity.rendermode !== "0" && Number(entity.renderamt ?? 0) < 40;
    if (!faint) models.add(Number(model));
  }
  return models;
}

/** The lower-case names of the map's textures, by index, as its texinfo refers to them. */
export function textureNames(bsp: Uint8Array): string[] {
  const view = new DataView(bsp.buffer, bsp.byteOffset, bsp.byteLength);
  const offset = view.getInt32(4 + LUMP.textures * 8, true);
  const count = view.getInt32(offset, true);
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    const rel = view.getInt32(offset + 4 + i * 4, true);
    names.push(rel < 0 ? "" : name16(bsp, offset + rel));
  }
  return names;
}

/** The map's faces as a player sees them. */
export function readLevel(bsp: Uint8Array): Level {
  const level = readFaces(bsp);
  return { ...level, faces: seenFaces(level.faces) };
}

/** Every face of the world and of the brush entities a player sees, tool textures and all. */
export function readFaces(bsp: Uint8Array): Level {
  const view = new DataView(bsp.buffer, bsp.byteOffset, bsp.byteLength);
  if (bsp.length < 4 + 15 * 8 || view.getInt32(0, true) !== 30) throw new Error("not a BSP version 30 map");
  const lump = (index: number) => {
    const offset = view.getInt32(4 + index * 8, true);
    const length = view.getInt32(8 + index * 8, true);
    if (offset < 0 || length < 0 || offset + length > bsp.length) throw new Error("BSP lump out of range");
    return { offset, length };
  };
  const f32 = (at: number) => view.getFloat32(at, true);
  const planes = lump(LUMP.planes).offset;
  const vertices = lump(LUMP.vertices).offset;
  const texinfo = lump(LUMP.texinfo).offset;
  const faces = lump(LUMP.faces).offset;
  const edges = lump(LUMP.edges).offset;
  const surfedges = lump(LUMP.surfedges).offset;
  const models = lump(LUMP.models);
  const lighting = lump(LUMP.lighting);
  const names = textureNames(bsp);
  const entities = readEntities(bsp);

  const out: Face[] = [];
  for (const model of drawnModels(entities)) {
    if ((model + 1) * 64 > models.length) continue;
    const first = view.getInt32(models.offset + model * 64 + 56, true);
    const count = view.getInt32(models.offset + model * 64 + 60, true);
    for (let f = first; f < first + count; f++) {
      const at = faces + f * 20;
      const info = texinfo + view.getUint16(at + 10, true) * 40;
      const texture = names[view.getInt32(info + 32, true)] ?? "";
      const plane = planes + view.getUint16(at, true) * 20;
      const n: Vec3 = [f32(plane), f32(plane + 4), f32(plane + 8)];
      const normal: Vec3 = view.getUint16(at + 2, true) ? [-n[0], -n[1], -n[2]] : n;
      const firstEdge = view.getInt32(at + 4, true);
      const points: Vec3[] = [];
      for (let e = 0; e < view.getUint16(at + 8, true); e++) {
        const surfedge = view.getInt32(surfedges + (firstEdge + e) * 4, true);
        const edge = edges + Math.abs(surfedge) * 4;
        const vertex = vertices + view.getUint16(surfedge >= 0 ? edge : edge + 2, true) * 12;
        points.push([f32(vertex), f32(vertex + 4), f32(vertex + 8)]);
      }
      const axes: TexAxes = {
        s: [f32(info), f32(info + 4), f32(info + 8), f32(info + 12)],
        t: [f32(info + 16), f32(info + 20), f32(info + 24), f32(info + 28)],
      };
      const lit = bsp[at + 12] !== 255 && view.getInt32(at + 16, true) >= 0;
      out.push({
        points,
        normal,
        texture,
        axes,
        light: lit ? lightmap(points, axes, view.getInt32(at + 16, true)) : null,
      });
    }
  }
  return { faces: out, lighting: bsp.subarray(lighting.offset, lighting.offset + lighting.length), entities };
}

/** The faces a player could see: no tool textures, and no sealed-off credits. */
export function seenFaces(faces: Face[]): Face[] {
  return withoutCredits(faces.filter((face) => !TOOL_TEXTURE.test(face.texture)));
}

/** The brightest a luxel of a face no light reaches gets: lightmaps carry a little noise. */
const UNLIT = 8;

/** No light reaches the face: every luxel of its lightmap is black. A face drawn at full brightness is lit. */
export function unlit(face: Face, lighting: Uint8Array): boolean {
  if (!face.light) return false;
  const { offset, width, height } = face.light;
  const end = Math.min(offset + width * height * 3, lighting.length);
  for (let at = offset; at < end; at++) if (lighting[at]! > UNLIT) return false;
  return true;
}

/** A face's lightmap extents: one luxel every 16 texels, over the texels the face covers. */
export function lightmap(points: readonly Vec3[], axes: TexAxes, offset: number): Lightmap {
  let sMin = Infinity;
  let sMax = -Infinity;
  let tMin = Infinity;
  let tMax = -Infinity;
  for (const p of points) {
    const s = p[0] * axes.s[0] + p[1] * axes.s[1] + p[2] * axes.s[2] + axes.s[3];
    const t = p[0] * axes.t[0] + p[1] * axes.t[1] + p[2] * axes.t[2] + axes.t[3];
    sMin = Math.min(sMin, s);
    sMax = Math.max(sMax, s);
    tMin = Math.min(tMin, t);
    tMax = Math.max(tMax, t);
  }
  const s0 = Math.floor(sMin / 16);
  const t0 = Math.floor(tMin / 16);
  return { offset, width: Math.ceil(sMax / 16) - s0 + 1, height: Math.ceil(tMax / 16) - t0 + 1, s0, t0 };
}

/**
 * Leaves out mappers' credits, sealed off outside the play area: the credits textures, and plain "white" faces
 * beside them, such as de_dust2's box around "djcredit2".
 */
export function withoutCredits(faces: Face[]): Face[] {
  const credits = faces.filter((face) => /credit/.test(face.texture)).map((face) => centre(face.points));
  if (!credits.length) return faces;
  const near = (c: Vec3) =>
    credits.some((d) => Math.max(Math.abs(c[0] - d[0]), Math.abs(c[1] - d[1]), Math.abs(c[2] - d[2])) <= 192);
  return faces.filter(
    (face) => !/credit/.test(face.texture) && !(face.texture === "white" && near(centre(face.points))),
  );
}
