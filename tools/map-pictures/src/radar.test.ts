import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { fixtureBsp, floor } from "./fixture";
import { readLevel } from "./level";
import { type Channels, encodePng } from "./png";
import { drawRadar, encodeRadar, RADAR_LOOK, radarManifestSource, radarPlacement, tone } from "./radar";
import { embeddedTextures } from "./textures";

describe("a radar picture's placement", () => {
  it("is the map's extent and a margin, at the look's units a pixel", () => {
    expect(radarPlacement([-1000.5, 2000], [-300, 700.2])).toEqual({
      left: -1065,
      top: 765,
      unitsPerPixel: 3,
      width: 1043, // 3,129 units, from -1,065 to 2,064
      height: 377, // 1,129 units, from -364 up to 765
    });
  });

  it("gives a map too big for the longest side more units a pixel", () => {
    const placement = radarPlacement([-8000, 8000], [0, 100]);
    expect(placement.unitsPerPixel).toBe(3.94); // 16,128 units over 4,096 pixels, rounded up to hundredths
    expect(placement.width).toBeLessThanOrEqual(RADAR_LOOK.maxSide);
  });
});

describe("drawing a radar picture", () => {
  // Sand in the south half; a darker floor 32 units up in the north half.
  const bsp = fixtureBsp(
    [
      { points: floor(0, 0, 128, 0), normal: [0, 0, 1], texture: "sand" },
      { points: floor(0, 128, 128, 32), normal: [0, 0, 1], texture: "dark" },
      { points: floor(0, 128, 128, 0), normal: [0, 0, -1], texture: "sand" }, // a ceiling: faces away
    ],
    [
      { name: "sand", color: [200, 160, 100] },
      { name: "dark", color: [40, 50, 60] },
    ],
    '{"classname" "worldspawn"}',
  );
  const level = readLevel(bsp);
  const textures = embeddedTextures(bsp);
  const image = drawRadar(level, textures);
  const { placement, rgba } = image;
  /** The pixel a point of the map is on: its index and its RGBA. */
  const at = (x: number, y: number) => {
    const u = Math.floor((x - placement.left) / placement.unitsPerPixel);
    const v = Math.floor((placement.top - y) / placement.unitsPerPixel);
    const i = v * placement.width + u;
    return { i, rgba: [...rgba.subarray(i * 4, i * 4 + 4)] };
  };

  it("lies around the map, north up", () => {
    expect(placement).toEqual({ left: -64, top: 320, unitsPerPixel: 3, width: 86, height: 128 });
    expect(at(64, 64).rgba).toEqual([200, 160, 100, 255]);
    expect(at(64, 192).rgba).toEqual([40, 50, 60, 255]); // the ceiling under it faces away
  });

  it("is see-through around the map, and partly so on its edges", () => {
    expect(at(-30, 64).rgba).toEqual([0, 0, 0, 0]);
    // y = 256 is the map's north edge: the pixel from 254 to 257 covers two of its four samples.
    expect(at(64, 255.5).rgba).toEqual([40, 50, 60, 128]);
  });

  it("comes out the same drawn in small tiles", () => {
    const tiled = drawRadar(level, textures, { ...RADAR_LOOK, tile: 16 });
    expect(tiled.placement).toEqual(placement);
    expect(Buffer.from(tiled.rgba).equals(Buffer.from(rgba))).toBe(true);
  });

  it("stores the toned colours as a JPEG and where the map is as the mask's alpha", () => {
    const { picture, mask } = encodeRadar(image);
    const sof = picture.findIndex((byte, i) => byte === 0xff && picture[i + 1] === 0xc0);
    expect([(picture[sof + 5]! << 8) | picture[sof + 6]!, (picture[sof + 7]! << 8) | picture[sof + 8]!]).toEqual([
      128, 86,
    ]);
    const alpha = decodePng(mask);
    expect([alpha.width, alpha.height, alpha.channels]).toEqual([86, 128, 2]);
    for (const [x, y, a] of [
      [64, 64, 255],
      [-30, 64, 0],
      [64, 255.5, 128],
    ] as const) {
      const { i } = at(x, y);
      expect([alpha.pixels[i * 2], alpha.pixels[i * 2 + 1]]).toEqual([255, a]);
    }
  });
});

describe("the radar's look", () => {
  it("turns colour down by a third towards its grey, and darkens it", () => {
    // Its grey is 160: red (200 × 0.7 + 160 × 0.3) × 0.82 = 154.16, green 160 × 0.82, blue (84 + 48) × 0.82.
    expect(tone([200, 160, 120])).toEqual([154, 131, 108]);
    expect(tone([90, 90, 90], { saturation: 0.7, brightness: 1 })).toEqual([90, 90, 90]); // a grey stays grey
  });
});

describe("the radar manifest's source", () => {
  it("lists each map on a line, in name order, quoting names that aren't identifiers", () => {
    const one = { left: -64, top: 320, unitsPerPixel: 3, width: 86, height: 128 };
    expect(radarManifestSource({ de_dust2: one, "2fort": { ...one, unitsPerPixel: 3.5 }, aim_map: one })).toBe(
      [
        "// Written by tools/map-pictures (npm run map-radar): where each map's radar picture lies. Don't edit it by hand.",
        'import type { RadarManifest } from "./radar";',
        "",
        "export const RADAR_PLACEMENTS: RadarManifest = {",
        '  "2fort": { left: -64, top: 320, unitsPerPixel: 3.5, width: 86, height: 128 },',
        "  aim_map: { left: -64, top: 320, unitsPerPixel: 3, width: 86, height: 128 },",
        "  de_dust2: { left: -64, top: 320, unitsPerPixel: 3, width: 86, height: 128 },",
        "};",
        "",
      ].join("\n"),
    );
    expect(radarManifestSource({})).toContain("export const RADAR_PLACEMENTS: RadarManifest = {};");
  });
});

/** The pixels of a PNG `encodePng` wrote: its chunks checked, its rows inflated and unfiltered. */
function decodePng(png: Uint8Array) {
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(png.buffer, png.byteOffset);
  const chunks: Record<string, Uint8Array> = {};
  for (let at = 8; at < png.length;) {
    const length = view.getUint32(at);
    const type = new TextDecoder().decode(png.subarray(at + 4, at + 8));
    chunks[type] = png.subarray(at + 8, at + 8 + length);
    at += 12 + length;
  }
  const header = new DataView(chunks.IHDR!.buffer, chunks.IHDR!.byteOffset);
  const width = header.getUint32(0);
  const height = header.getUint32(4);
  const channels = ({ 0: 1, 4: 2, 2: 3, 6: 4 } as Record<number, number>)[chunks.IHDR![9]!]!;
  const raw = inflateSync(chunks.IDAT!);
  const stride = width * channels;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? out[y * stride + i - channels]! : 0;
      const up = y > 0 ? out[(y - 1) * stride + i]! : 0;
      const upLeft = y > 0 && i >= channels ? out[(y - 1) * stride + i - channels]! : 0;
      const p = left + up - upLeft;
      const paeth =
        Math.abs(p - left) <= Math.abs(p - up) && Math.abs(p - left) <= Math.abs(p - upLeft)
          ? left
          : Math.abs(p - up) <= Math.abs(p - upLeft)
            ? up
            : upLeft;
      const predicted = [0, left, up, (left + up) >> 1, paeth][filter]!;
      out[y * stride + i] = (raw[y * (stride + 1) + 1 + i]! + predicted) & 0xff;
    }
  }
  return { width, height, channels, depth: chunks.IHDR![8], pixels: out, ended: "IEND" in chunks };
}

describe("PNG files", () => {
  it("keep every pixel, whichever filter each row takes", () => {
    for (const channels of [1, 2, 3, 4] as Channels[]) {
      const width = 13;
      const height = 9;
      // Rows that suit different filters: flat, ramps across, ramps down, and noise.
      const pixels = Uint8Array.from({ length: width * height * channels }, (_, i) => {
        const y = Math.floor(i / (width * channels));
        return [7, i * 3, y * 20, (i * 2654435761) >>> 24][y % 4]! & 0xff;
      });
      const png = decodePng(encodePng(pixels, width, height, channels));
      expect({ ...png, pixels: undefined }).toEqual({
        width,
        height,
        channels,
        depth: 8,
        pixels: undefined,
        ended: true,
      });
      expect(Buffer.from(png.pixels).equals(Buffer.from(pixels))).toBe(true);
    }
  });

  it("won't write pixels that don't fill the picture", () => {
    expect(() => encodePng(new Uint8Array(5), 2, 2, 1)).toThrow(/Expected 4 bytes, got 5/);
  });
});
