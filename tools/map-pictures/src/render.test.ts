import { MAP_PICTURE_SIZES } from "@frag16/protocol/maps";
import { describe, expect, it } from "vitest";
import { angledCamera, bestYaw, fill } from "./camera";
import { fixtureBsp, floor } from "./fixture";
import { readLevel, unlit } from "./level";
import { renderMap, TWEAKS } from "./pictures";
import { brighten, rasterize } from "./raster";
import { resample } from "./resample";
import { embeddedTextures } from "./textures";
import { dot, type Vec3 } from "./vector";

const entities = '{"classname" "worldspawn"}';
const textures = [
  { name: "sand", color: [200, 160, 100] as const },
  { name: "{fence", color: [10, 10, 10] as const },
  { name: "{grate", color: [10, 10, 10] as const, holes: true },
];

describe("the camera", () => {
  it("looks down at the pitch, with right and up square to the view", () => {
    for (const [yaw, pitch] of [
      [0, 35],
      [135, 35],
      [30, 90],
    ] as const) {
      const { forward, right, up } = angledCamera(yaw, pitch);
      expect(forward[2]).toBeCloseTo(-Math.sin((pitch * Math.PI) / 180), 6);
      expect(dot(forward, right)).toBeCloseTo(0, 6);
      expect(dot(forward, up)).toBeCloseTo(0, 6);
      expect(dot(right, right)).toBeCloseTo(1, 6);
      expect(right[2]).toBeCloseTo(0, 6);
      expect(up[2]).toBeGreaterThan(0);
    }
  });

  it("turns a map to fill a wide frame", () => {
    // Flat ground, seen 35° down: its depth shrinks by sin 35°, so 1742 deep shows as 1000 high, 1600 wide fills.
    const ground = (x: number, y: number): Vec3[] => [
      [0, 0, 0],
      [x, 0, 0],
      [x, y, 0],
      [0, y, 0],
    ];
    expect(bestYaw(ground(1742, 1600), 35, 16 / 10)).toBe(0); // looking east, along x
    expect(bestYaw(ground(1600, 1742), 35, 16 / 10)).toBe(90); // looking north, along y
    expect(fill(1.6, 1.6)).toBe(1);
    expect(fill(0.8, 1.6)).toBe(0.5);
  });
});

describe("drawing a map", () => {
  const bsp = fixtureBsp(
    [
      { points: floor(0, 0, 256, 0), normal: [0, 0, 1], texture: "sand", light: [255, 255, 255] },
      { points: floor(0, 0, 256, -64), normal: [0, 0, -1], texture: "sand" },
    ],
    textures,
    entities,
  );
  const top = angledCamera(0, 90);

  it("textures and lights what faces the camera, and skips what faces away", () => {
    const level = readLevel(bsp);
    const frame = rasterize(level, embeddedTextures(bsp), top, 64);
    expect([frame.width, frame.height]).toEqual([64, 64]);
    const centre = (32 * 64 + 32) * 3;
    expect(frame.covered[32 * 64 + 32]).toBe(1);
    expect(frame.color[centre]).toBeCloseTo((200 / 255) * brighten(1), 5);
    expect(frame.color[centre + 2]).toBeCloseTo((100 / 255) * brighten(1), 5);
    expect(frame.covered[0]).toBe(0); // the margin around the map
  });

  it("draws the nearest face where two overlap, and sees through a fence's holes", () => {
    const lower = { points: floor(0, 0, 256, 0), normal: [0, 0, 1] as Vec3, texture: "sand" };
    const map = fixtureBsp(
      [lower, { points: floor(0, 0, 256, 64), normal: [0, 0, 1], texture: "{fence" }],
      textures,
      entities,
    );
    const frame = rasterize(readLevel(map), embeddedTextures(map), top, 32);
    expect(frame.color[(16 * 32 + 16) * 3]).toBeCloseTo(10 / 255, 5); // the fence, above the sand
    const grate = fixtureBsp(
      [lower, { points: floor(0, 0, 256, 64), normal: [0, 0, 1], texture: "{grate" }],
      textures,
      entities,
    );
    const through = rasterize(readLevel(grate), embeddedTextures(grate), top, 32);
    expect(through.color[(16 * 32 + 16) * 3]).toBeCloseTo(200 / 255, 5); // all holes: the sand below
  });

  it("scales a frame down by averaging, fitting it inside or filling the picture", () => {
    const frame = {
      width: 4,
      height: 2,
      color: Float32Array.from({ length: 24 }, () => 1),
      covered: Uint8Array.from([1, 1, 1, 1, 1, 1, 1, 1]),
    };
    const contain = resample(frame, 4, 4, "contain", [0, 0, 0]);
    expect([...contain.subarray(0, 3)]).toEqual([0, 0, 0]); // above the frame: background
    expect([...contain.subarray((1 * 4 + 1) * 3, (1 * 4 + 1) * 3 + 3)]).toEqual([255, 255, 255]);
    const cover = resample(frame, 4, 4, "cover", [0, 0, 0]);
    expect(cover.every((v) => v === 255)).toBe(true);
    const half = { ...frame, covered: Uint8Array.from([1, 0, 1, 0, 1, 0, 1, 0]) };
    expect(resample(half, 2, 1, "contain", [0, 0, 0])[0]).toBe(128);
  });

  it("makes a JPEG at each size the manifest names", () => {
    const { pictures, faces, missing } = renderMap(bsp, []);
    expect(faces).toBe(2);
    expect(missing).toEqual([]);
    for (const size of ["thumb", "backdrop"] as const) {
      const jpeg = pictures[size];
      const sof = jpeg.findIndex((byte, i) => byte === 0xff && jpeg[i + 1] === 0xc0);
      expect([(jpeg[sof + 5]! << 8) | jpeg[sof + 6]!, (jpeg[sof + 7]! << 8) | jpeg[sof + 8]!]).toEqual([
        MAP_PICTURE_SIZES[size].height,
        MAP_PICTURE_SIZES[size].width,
      ]);
    }
  });

  it("leaves out a stock map's unseen filler", () => {
    expect(renderMap(bsp, [], { unseen: ["sand"] }).faces).toBe(0);
    expect(TWEAKS.de_inferno?.unseen).toEqual(["babtech_wall03"]);
  });

  it("leaves out what a map has far above or below its play area", () => {
    expect(renderMap(bsp, [], { heights: [-16, 16] }).faces).toBe(1);
    expect(renderMap(bsp, [], { heights: [-64, 0] }).faces).toBe(2);
    expect(renderMap(bsp, [], { heights: [100, 200] }).faces).toBe(0);
  });

  it("can draw the faces no light reaches at their textures' own brightness", () => {
    const dark = fixtureBsp(
      [
        { points: floor(0, 0, 256, 0), normal: [0, 0, 1], texture: "sand", light: [0, 0, 0] },
        { points: floor(512, 0, 256, 0), normal: [0, 0, 1], texture: "sand", light: [128, 128, 128] },
      ],
      textures,
      entities,
    );
    const level = readLevel(dark);
    expect(level.faces.map((face) => unlit(face, level.lighting))).toEqual([true, false]);
    // The same map drawn both ways: brighter where the lightmap was black, the same where it wasn't.
    const plain = renderMap(dark, []).pictures.backdrop;
    const lit = renderMap(dark, [], { lightUnlit: true }).pictures.backdrop;
    expect(lit).not.toEqual(plain);
    expect(lit.length).toBeGreaterThan(0);
  });
});
