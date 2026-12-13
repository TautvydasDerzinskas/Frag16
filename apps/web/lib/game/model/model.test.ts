import { describe, expect, it } from "vitest";
import { ModelError, parseModel, TextureFlag } from "./mdl";
import { drawModel, type Picture } from "./picture";
import { playerModelPath, picturesFrom } from "./pictures";
import { poseBones } from "./pose";

// Tiny studio models built byte by byte, in the version 10 layout the reader expects (Valve's files can't be in the
// repository). Offsets follow the engine's studio.h structures.
type BoneSpec = { name: string; parent?: number; value?: number[]; scale?: number[] };
/** Packed channel data for one bone channel: [valid, total] run headers packed as (valid | total << 8), then values. */
type Channel = { bone: number; channel: number; data: number[] };
type SeqSpec = { name: string; frames?: number; blends?: Channel[][] };
type TexSpec = {
  width: number;
  height: number;
  flags?: number;
  pixels: number[];
  colors: Record<number, [number, number, number]>;
};
type Corner = [number, number, number, number];
type MeshSpec = { skin: number; strips: { fan?: boolean; corners: Corner[] }[] };
type ModelSpec = { vertices: number[][]; vertexBones?: number[]; normals?: number[][]; meshes: MeshSpec[] };
type Spec = {
  bones?: BoneSpec[];
  sequences?: SeqSpec[];
  textures?: TexSpec[];
  parts?: ModelSpec[][];
  magic?: string;
  version?: number;
};

function buildModel(spec: Spec): Uint8Array {
  const view = new DataView(new ArrayBuffer(1 << 18));
  let at = 244;
  const take = (size: number) => ((at += size), at - size);
  const i32 = (o: number, v: number) => view.setInt32(o, v, true);
  const f32 = (o: number, v: number) => view.setFloat32(o, v, true);
  const i16 = (o: number, v: number) => view.setInt16(o, v, true);
  const str = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  str(0, spec.magic ?? "IDST");
  i32(4, spec.version ?? 10);
  str(8, "test.mdl");

  const bones = spec.bones ?? [{ name: "root" }];
  const boneAt = take(112 * bones.length);
  bones.forEach((b, i) => {
    const o = boneAt + i * 112;
    str(o, b.name);
    i32(o + 32, b.parent ?? -1);
    for (let k = 0; k < 6; k++) {
      f32(o + 64 + k * 4, b.value?.[k] ?? 0);
      f32(o + 88 + k * 4, b.scale?.[k] ?? 1);
    }
  });
  i32(140, bones.length);
  i32(144, boneAt);

  const sequences = spec.sequences ?? [{ name: "idle" }];
  const seqAt = take(176 * sequences.length);
  sequences.forEach((s, i) => {
    const o = seqAt + i * 176;
    const blends = s.blends ?? [[]];
    str(o, s.name);
    i32(o + 56, s.frames ?? 1);
    i32(o + 120, blends.length);
    const animAt = take(bones.length * 12 * blends.length);
    i32(o + 124, animAt);
    blends.forEach((channels, b) => {
      for (const { bone, channel, data } of channels) {
        const anim = animAt + (b * bones.length + bone) * 12;
        const valuesAt = take(data.length * 2);
        data.forEach((v, k) => i16(valuesAt + k * 2, v));
        view.setUint16(anim + channel * 2, valuesAt - anim, true);
      }
    });
  });
  i32(164, sequences.length);
  i32(168, seqAt);

  const textures = spec.textures ?? [];
  const texAt = take(80 * textures.length);
  textures.forEach((t, i) => {
    const o = texAt + i * 80;
    str(o, `t${i}.bmp`);
    i32(o + 64, t.flags ?? 0);
    i32(o + 68, t.width);
    i32(o + 72, t.height);
    const data = take(t.width * t.height + 768);
    i32(o + 76, data);
    t.pixels.forEach((p, k) => view.setUint8(data + k, p));
    for (const [index, rgb] of Object.entries(t.colors))
      rgb.forEach((c, k) => view.setUint8(data + t.width * t.height + Number(index) * 3 + k, c));
  });
  i32(180, textures.length);
  i32(184, texAt);
  const skinAt = take(2 * textures.length);
  textures.forEach((_, i) => i16(skinAt + i * 2, i));
  i32(192, textures.length);
  i32(196, 1);
  i32(200, skinAt);

  const parts = spec.parts ?? [];
  const partAt = take(76 * parts.length);
  parts.forEach((models, p) => {
    const o = partAt + p * 76;
    str(o, `part${p}`);
    i32(o + 64, models.length);
    i32(o + 68, 1);
    const modelAt = take(112 * models.length);
    i32(o + 72, modelAt);
    models.forEach((m, k) => {
      const mo = modelAt + k * 112;
      const normals = m.normals ?? [[1, 0, 0]];
      str(mo, `model${k}`);
      i32(mo + 72, m.meshes.length);
      const meshAt = take(20 * m.meshes.length);
      i32(mo + 76, meshAt);
      i32(mo + 80, m.vertices.length);
      const vbAt = take(m.vertices.length);
      m.vertices.forEach((_, v) => view.setUint8(vbAt + v, m.vertexBones?.[v] ?? 0));
      i32(mo + 84, vbAt);
      const vAt = take(12 * m.vertices.length);
      m.vertices.forEach((v, n) => v.forEach((c, j) => f32(vAt + n * 12 + j * 4, c)));
      i32(mo + 88, vAt);
      i32(mo + 92, normals.length);
      const nbAt = take(normals.length);
      i32(mo + 96, nbAt);
      const nAt = take(12 * normals.length);
      normals.forEach((v, n) => v.forEach((c, j) => f32(nAt + n * 12 + j * 4, c)));
      i32(mo + 100, nAt);
      m.meshes.forEach((mesh, n) => {
        const meshO = meshAt + n * 20;
        const cmdAt = at;
        for (const strip of mesh.strips) {
          i16(take(2), strip.fan ? -strip.corners.length : strip.corners.length);
          for (const corner of strip.corners) corner.forEach((c) => i16(take(2), c));
        }
        i16(take(2), 0);
        i32(meshO + 4, cmdAt);
        i32(meshO + 8, mesh.skin);
      });
    });
  });
  i32(204, parts.length);
  i32(208, partAt);
  i32(72, at);
  return new Uint8Array(view.buffer.slice(0, at));
}

/** A square facing the viewer (+X), at depth x, `half` wide each side of the middle, from height z0 to z1. */
function square(
  x: number,
  half: number,
  z0: number,
  z1: number,
  skin: number,
  first = 0,
): { vertices: number[][]; mesh: MeshSpec } {
  return {
    vertices: [
      [x, -half, z0],
      [x, half, z0],
      [x, -half, z1],
      [x, half, z1],
    ],
    mesh: {
      skin,
      strips: [
        {
          corners: [
            [first, 0, 0, 0],
            [first + 1, 0, 1, 0],
            [first + 2, 0, 0, 1],
            [first + 3, 0, 1, 1],
          ],
        },
      ],
    },
  };
}

const RED: TexSpec = { width: 2, height: 2, pixels: [1, 1, 1, 1], colors: { 1: [200, 40, 40] } };
const BLUE: TexSpec = { width: 2, height: 2, pixels: [2, 2, 2, 2], colors: { 2: [40, 40, 200] } };

function oneSquare(texture: TexSpec = RED): Uint8Array {
  const { vertices, mesh } = square(0, 10, 0, 20, 0);
  return buildModel({ textures: [texture], parts: [[{ vertices, meshes: [mesh] }]] });
}

const pixel = (p: Picture, x: number, y: number) =>
  Array.from(p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4));

describe("studio models", () => {
  it("draws a model's textured triangles, lit, and leaves the rest of the picture clear", () => {
    const picture = drawModel(parseModel(oneSquare()), { width: 20, height: 20, yaw: 0 });
    const [r, g, b, a] = pixel(picture, 10, 10);
    expect(a).toBe(255);
    expect(r).toBeGreaterThan(150);
    expect(g).toBeLessThan(80);
    expect(b).toBeLessThan(80);
    expect(pixel(picture, 0, 0)[3]).toBe(0);
  });

  it("reads only version 10 studio models", () => {
    expect(() => parseModel(buildModel({ magic: "IDSQ" }))).toThrow(ModelError);
    expect(() => parseModel(buildModel({ version: 6 }))).toThrow(ModelError);
    expect(() => parseModel(new Uint8Array(100))).toThrow(ModelError);
  });

  it("refuses counts and offsets that point outside the file", () => {
    const bytes = oneSquare();
    const view = new DataView(bytes.buffer);
    const broken = (offset: number, value: number) => {
      const copy = bytes.slice();
      new DataView(copy.buffer).setInt32(offset, value, true);
      return copy;
    };
    expect(() => parseModel(broken(140, 100_000))).toThrow(ModelError);
    expect(() => parseModel(broken(184, bytes.length - 10))).toThrow(ModelError);
    expect(() => parseModel(broken(208, -50))).toThrow(ModelError);
    // The mesh's triangle commands moved past the end of the file.
    const partAt = view.getInt32(208, true),
      modelAt = view.getInt32(partAt + 72, true),
      meshAt = view.getInt32(modelAt + 76, true);
    expect(() => parseModel(broken(meshAt + 4, bytes.length))).toThrow(RangeError);
  });

  it("refuses a triangle that names a vertex the model lacks", () => {
    const { vertices, mesh } = square(0, 10, 0, 20, 0);
    mesh.strips[0]!.corners[3]![0] = 9;
    expect(() => parseModel(buildModel({ textures: [RED], parts: [[{ vertices, meshes: [mesh] }]] }))).toThrow(
      ModelError,
    );
  });

  it("reads packed animation values, repeating a run's last value", () => {
    // Runs: [2 values, covering 2 frames] 5 7, then [1 value, covering 2 frames] 9.
    const data = [2 | (2 << 8), 5, 7, 1 | (2 << 8), 9];
    const model = parseModel(
      buildModel({ sequences: [{ name: "move", frames: 4, blends: [[{ bone: 0, channel: 0, data }]] }] }),
    );
    const x = (frame: number) => poseBones(model, { sequence: "move", frame })[0]![3];
    expect([0, 1, 2, 3].map(x)).toEqual([5, 7, 9, 9]);
    // A run covering more frames than it lists values holds its last value.
    const held = parseModel(
      buildModel({
        sequences: [{ name: "hold", frames: 3, blends: [[{ bone: 0, channel: 1, data: [1 | (3 << 8), 4] }]] }],
      }),
    );
    expect([0, 1, 2].map((frame) => poseBones(held, { sequence: "hold", frame })[0]![7])).toEqual([4, 4, 4]);
  });

  it("refuses a packed animation that never reaches its frame", () => {
    const model = parseModel(
      buildModel({
        sequences: [{ name: "stuck", frames: 2, blends: [[{ bone: 0, channel: 0, data: [1 | (0 << 8), 3] }]] }],
      }),
    );
    expect(() => poseBones(model, { sequence: "stuck", frame: 1 })).toThrow(ModelError);
  });

  it("takes each blend's pose from its own block", () => {
    const blends = [
      [{ bone: 0, channel: 2, data: [1 | (1 << 8), 2] }],
      [{ bone: 0, channel: 2, data: [1 | (1 << 8), 6] }],
    ];
    const model = parseModel(buildModel({ sequences: [{ name: "aim", blends }] }));
    expect(poseBones(model, { sequence: "aim", blend: 0 })[0]![11]).toBe(2);
    expect(poseBones(model, { sequence: "aim", blend: 1 })[0]![11]).toBe(6);
  });

  it("puts each bone on top of its parent, turned with it", () => {
    // The parent stands at x 10, turned 90° about Z; the child sits 5 along its parent's x, so 5 along the world's y.
    const model = parseModel(
      buildModel({
        bones: [
          { name: "parent", value: [10, 0, 0, 0, 0, Math.PI / 2] },
          { name: "child", parent: 0, value: [5, 0, 0, 0, 0, 0] },
        ],
      }),
    );
    const child = poseBones(model)[1]!;
    expect(child[3]).toBeCloseTo(10);
    expect(child[7]).toBeCloseTo(5);
  });

  it("lets a held model follow its holder's bones by name", () => {
    const holder = parseModel(
      buildModel({
        bones: [
          { name: "Bip01", value: [4, 0, 0, 0, 0, 0] },
          { name: "Bip01 R Hand", parent: 0, value: [0, 3, 0, 0, 0, 0] },
        ],
      }),
    );
    const weapon = parseModel(
      buildModel({
        bones: [
          { name: "Bip01" },
          { name: "Bip01 R Hand", parent: 0 },
          { name: "flash", parent: 1, value: [1, 0, 0, 0, 0, 0] },
        ],
      }),
    );
    const skeleton = { names: holder.bones.map((b) => b.name), matrices: poseBones(holder) };
    const [, hand, flash] = poseBones(weapon, {}, skeleton);
    expect([hand![3], hand![7]]).toEqual([4, 3]);
    expect([flash![3], flash![7]]).toEqual([5, 3]);
  });

  it("leaves palette index 255 of a masked texture see-through", () => {
    const masked: TexSpec = {
      width: 2,
      height: 2,
      flags: TextureFlag.Masked,
      pixels: [255, 255, 255, 255],
      colors: { 255: [0, 0, 255] },
    };
    const picture = drawModel(parseModel(oneSquare(masked)), { width: 20, height: 20, yaw: 0 });
    expect(picture.data.every((v, i) => i % 4 !== 3 || v === 0)).toBe(true);
    // Unmasked, the same index is drawn.
    const plain = drawModel(parseModel(oneSquare({ ...masked, flags: 0 })), { width: 20, height: 20, yaw: 0 });
    expect(pixel(plain, 10, 10)[3]).toBe(255);
  });

  it("hides what is behind a nearer triangle, whatever order they come in", () => {
    const near = square(5, 10, 0, 20, 0);
    const far = square(-5, 10, 0, 20, 1, 4);
    const both = (meshes: MeshSpec[]) =>
      drawModel(
        parseModel(
          buildModel({
            textures: [RED, BLUE],
            parts: [[{ vertices: [...near.vertices, ...far.vertices], meshes }]],
          }),
        ),
        { width: 20, height: 20, yaw: 0 },
      );
    for (const picture of [both([near.mesh, far.mesh]), both([far.mesh, near.mesh])]) {
      const [r, , b] = pixel(picture, 10, 10);
      expect(r).toBeGreaterThan(b!);
    }
  });

  it("fits a bust to the model's top and cuts it at the bottom edge", () => {
    const model = parseModel(
      buildModel({ textures: [RED], parts: [[{ ...square(0, 5, 0, 60, 0), meshes: [square(0, 5, 0, 60, 0).mesh] }]] }),
    );
    const bust = drawModel(model, { width: 20, height: 20, yaw: 0, crop: "bust" });
    const full = drawModel(model, { width: 20, height: 20, yaw: 0 });
    expect(pixel(bust, 10, 0)[3]).toBe(0);
    expect(pixel(bust, 10, 19)[3]).toBe(255);
    expect(pixel(full, 10, 19)[3]).toBe(0);
    // A bust shows less of the model, so bigger: wider on screen than the whole model is.
    const width = (p: Picture) => Array.from({ length: 20 }, (_, x) => pixel(p, x, 15)[3]).filter((a) => a! > 0).length;
    expect(width(bust)).toBeGreaterThan(width(full));
  });

  it("draws nothing for a model without triangles", () => {
    const picture = drawModel(parseModel(buildModel({})), { width: 8, height: 8 });
    expect(picture.data.every((v) => v === 0)).toBe(true);
  });

  it("names a player model's file, and refuses names that would leave the player models' folder", () => {
    expect(playerModelPath("zombie_source")).toBe("cstrike/models/player/zombie_source/zombie_source.mdl");
    for (const name of ["../../valve/x", "a/b", "..", ".hidden", "", "x".repeat(65)])
      expect(playerModelPath(name)).toBeUndefined();
  });

  it("reads each file and draws each look once, and gives nothing for files it can't read", async () => {
    const files: Record<string, Uint8Array> = { "a.mdl": oneSquare(), "bad.mdl": new Uint8Array(300) };
    const reads: string[] = [];
    const pictures = picturesFrom(
      async (path) => (reads.push(path), files[path]),
      async (p) => `${p.width}x${p.height}`,
    );
    expect(await pictures.model({ path: "a.mdl", width: 8, height: 12 })).toBe("8x12");
    expect(await pictures.model({ path: "a.mdl", width: 8, height: 12 })).toBe("8x12");
    expect(await pictures.model({ path: "a.mdl", width: 4, height: 4 })).toBe("4x4");
    expect(reads).toEqual(["a.mdl"]);
    expect(await pictures.model({ path: "bad.mdl", width: 4, height: 4 })).toBeUndefined();
    expect(await pictures.model({ path: "missing.mdl", width: 4, height: 4 })).toBeUndefined();
    expect(await pictures.image("missing.tga")).toBeUndefined();
  });
});
