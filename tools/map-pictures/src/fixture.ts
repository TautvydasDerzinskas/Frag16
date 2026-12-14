// Tiny BSP version 30 maps for the tests, built in memory: no game data needed.
import { lightmap, type TexAxes } from "./level";
import type { Vec3 } from "./vector";

export type FixtureFace = {
  points: Vec3[];
  normal: Vec3;
  texture: string;
  /** Every luxel this colour; none for a face drawn at full brightness. */
  light?: readonly [number, number, number];
  /** The brush model it belongs to: 0 for the world. */
  model?: number;
};

export type FixtureTexture = {
  name: string;
  /** Every texel this colour; none for a texture kept in a WAD. */
  color?: readonly [number, number, number];
  /** Every texel a hole (palette index 255), as in a fence's gaps. */
  holes?: boolean;
};

/** Texture axes as the map compiler picks them, from the face's main direction. */
function axesFor(normal: Vec3): TexAxes {
  const [x, y, z] = normal.map(Math.abs) as [number, number, number];
  if (z >= x && z >= y) return { s: [1, 0, 0, 0], t: [0, -1, 0, 0] };
  if (x >= y) return { s: [0, 1, 0, 0], t: [0, 0, -1, 0] };
  return { s: [1, 0, 0, 0], t: [0, 0, -1, 0] };
}

/** An 8 × 8 miptex in one colour (palette index 1, or 255 for holes), or a name-only one for a texture in a WAD. */
export function miptex(texture: FixtureTexture): Uint8Array {
  const header = new Uint8Array(40);
  const view = new DataView(header.buffer);
  header.set(new TextEncoder().encode(texture.name.slice(0, 15)));
  view.setUint32(16, 8, true);
  view.setUint32(20, 8, true);
  if (!texture.color) return header;
  const mips = [64, 16, 4, 1];
  let at = 40;
  mips.forEach((size, i) => {
    view.setUint32(24 + i * 4, at, true);
    at += size;
  });
  const body = new Uint8Array(at - 40 + 2 + 768 + 2).fill(texture.holes ? 255 : 1, 0, at - 40);
  body[at - 40] = 0; // the colour count, 256, as a little-endian u16
  body[at - 40 + 1] = 1;
  body.set(texture.color, at - 40 + 2 + 3);
  const out = new Uint8Array(40 + body.length);
  out.set(header);
  out.set(body, 40);
  return out;
}

class Bytes {
  parts: Uint8Array[] = [];
  length = 0;
  push(bytes: Uint8Array): number {
    const at = this.length;
    this.parts.push(bytes);
    this.length += bytes.length;
    return at;
  }
  join(): Uint8Array {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const part of this.parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
}

function record(size: number, fill: (view: DataView) => void): Uint8Array {
  const out = new Uint8Array(size);
  fill(new DataView(out.buffer));
  return out;
}

/** A map with these faces, textures and entities (the worldspawn first, as `"key" "value"` blocks). */
export function fixtureBsp(faces: FixtureFace[], textures: FixtureTexture[], entities: string): Uint8Array {
  const sorted = [...faces].sort((a, b) => (a.model ?? 0) - (b.model ?? 0));
  const planes = new Bytes();
  const vertices = new Bytes();
  const texinfo = new Bytes();
  const faceLump = new Bytes();
  const lighting = new Bytes();
  const edges = new Bytes();
  const surfedges = new Bytes();
  edges.push(new Uint8Array(4)); // edge 0 is never used: surfedges sign their edge's index
  let vertexCount = 0;
  sorted.forEach((face, f) => {
    const [nx, ny, nz] = face.normal;
    const p0 = face.points[0]!;
    planes.push(
      record(20, (v) => {
        v.setFloat32(0, nx, true);
        v.setFloat32(4, ny, true);
        v.setFloat32(8, nz, true);
        v.setFloat32(12, nx * p0[0] + ny * p0[1] + nz * p0[2], true);
      }),
    );
    const firstVertex = vertexCount;
    for (const p of face.points) {
      vertices.push(
        record(12, (v) => {
          v.setFloat32(0, p[0], true);
          v.setFloat32(4, p[1], true);
          v.setFloat32(8, p[2], true);
        }),
      );
      vertexCount++;
    }
    const firstEdge = surfedges.length / 4;
    face.points.forEach((_, i) => {
      const index = edges.length / 4;
      edges.push(
        record(4, (v) => {
          v.setUint16(0, firstVertex + i, true);
          v.setUint16(2, firstVertex + ((i + 1) % face.points.length), true);
        }),
      );
      surfedges.push(record(4, (v) => v.setInt32(0, index, true)));
    });
    const axes = axesFor(face.normal);
    texinfo.push(
      record(40, (v) => {
        [...axes.s, ...axes.t].forEach((value, i) => v.setFloat32(i * 4, value, true));
        v.setInt32(
          32,
          Math.max(
            0,
            textures.findIndex((t) => t.name === face.texture),
          ),
          true,
        );
      }),
    );
    let lightOffset = -1;
    if (face.light) {
      const { width, height } = lightmap(face.points, axes, 0);
      const luxels = new Uint8Array(width * height * 3);
      for (let i = 0; i < width * height; i++) luxels.set(face.light, i * 3);
      lightOffset = lighting.push(luxels);
    }
    faceLump.push(
      record(20, (v) => {
        v.setUint16(0, f, true);
        v.setUint16(2, 0, true);
        v.setInt32(4, firstEdge, true);
        v.setUint16(8, face.points.length, true);
        v.setUint16(10, f, true);
        v.setUint32(12, face.light ? 0xffffff00 : 0xffffffff, true); // light styles: the first one normal, or none
        v.setInt32(16, lightOffset, true);
      }),
    );
  });

  const modelCount = Math.max(0, ...sorted.map((face) => face.model ?? 0)) + 1;
  const models = new Bytes();
  for (let m = 0; m < modelCount; m++) {
    const first = sorted.findIndex((face) => (face.model ?? 0) === m);
    const count = sorted.filter((face) => (face.model ?? 0) === m).length;
    models.push(
      record(64, (v) => {
        v.setInt32(56, Math.max(0, first), true);
        v.setInt32(60, count, true);
      }),
    );
  }

  const textureLump = new Bytes();
  const mips = textures.map(miptex);
  textureLump.push(
    record(4 + textures.length * 4, (v) => {
      v.setInt32(0, textures.length, true);
      let at = 4 + textures.length * 4;
      mips.forEach((mip, i) => {
        v.setInt32(4 + i * 4, at, true);
        at += mip.length;
      });
    }),
  );
  for (const mip of mips) textureLump.push(mip);

  const lumps: Uint8Array[] = Array.from({ length: 15 }, () => new Uint8Array(0));
  lumps[0] = new TextEncoder().encode(`${entities}\0`);
  lumps[1] = planes.join();
  lumps[2] = textureLump.join();
  lumps[3] = vertices.join();
  lumps[6] = texinfo.join();
  lumps[7] = faceLump.join();
  lumps[8] = lighting.join();
  lumps[12] = edges.join();
  lumps[13] = surfedges.join();
  lumps[14] = models.join();
  const file = new Bytes();
  const header = new Uint8Array(4 + 15 * 8);
  const view = new DataView(header.buffer);
  view.setInt32(0, 30, true);
  file.push(header);
  lumps.forEach((lump, i) => {
    const at = file.push(lump);
    file.push(new Uint8Array((4 - (lump.length % 4)) % 4));
    view.setInt32(4 + i * 8, at, true);
    view.setInt32(8 + i * 8, lump.length, true);
  });
  return file.join();
}

/** A square floor, `size` wide, at height `z`, facing up. */
export const floor = (x: number, y: number, size: number, z: number): Vec3[] => [
  [x, y, z],
  [x + size, y, z],
  [x + size, y + size, z],
  [x, y + size, z],
];
