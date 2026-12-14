import { describe, expect, it } from "vitest";
import { fixtureBsp, floor } from "./fixture";
import { readFaces, readLevel, withoutCredits } from "./level";
import { embeddedTextures, loadTextures, readMiptex } from "./textures";

const textures = [
  { name: "sand", color: [200, 160, 90] as const },
  { name: "wadtex" },
  { name: "sky" },
  { name: "djcredit2", color: [255, 255, 255] as const },
  { name: "white", color: [255, 255, 255] as const },
];

const entities = '{"classname" "worldspawn" "wad" "\\\\cs\\\\cstrike.wad"}{"classname" "func_buyzone" "model" "*1"}';

describe("reading a map", () => {
  const bsp = fixtureBsp(
    [
      { points: floor(0, 0, 64, 0), normal: [0, 0, 1], texture: "sand", light: [128, 128, 128] },
      { points: floor(64, 0, 64, 0), normal: [0, 0, 1], texture: "wadtex" },
      { points: floor(0, 0, 128, 256), normal: [0, 0, -1], texture: "sky" },
      { points: floor(512, 512, 32, 0), normal: [0, 0, 1], texture: "sand", model: 1 },
    ],
    textures,
    entities,
  );

  it("draws the world's faces, without tool textures or invisible brush entities", () => {
    expect(readFaces(bsp).faces.map((f) => f.texture)).toEqual(["sand", "wadtex", "sky"]);
    const { faces } = readLevel(bsp);
    expect(faces.map((f) => f.texture)).toEqual(["sand", "wadtex"]);
    expect(faces[0]?.normal).toEqual([0, 0, 1]);
    expect(faces[0]?.points).toHaveLength(4);
  });

  it("leaves out a see-through brush entity without an amount, which the game draws at none", () => {
    const walls = [
      '{"classname" "worldspawn"}',
      '{"classname" "func_wall" "model" "*1" "rendermode" "2"}',
      '{"classname" "func_wall" "model" "*2" "rendermode" "2" "renderamt" "255"}',
      '{"classname" "func_wall" "model" "*3"}',
      '{"classname" "func_wall" "model" "*4" "rendermode" "4" "renderamt" "20"}',
    ].join("");
    const faces = readFaces(
      fixtureBsp(
        [1, 2, 3, 4].map((model) => ({
          points: floor(model * 64, 0, 64, 0),
          normal: [0, 0, 1] as const,
          texture: "sand",
          model,
        })),
        textures,
        walls,
      ),
    ).faces;
    expect(faces.map((face) => face.points[0]?.[0])).toEqual([128, 192]);
  });

  it("finds each face's lightmap, one luxel every 16 texels", () => {
    const [lit, unlit] = readLevel(bsp).faces;
    expect(lit?.light).toEqual({ offset: 0, width: 5, height: 5, s0: 0, t0: -4 });
    expect(unlit?.light).toBeNull();
  });

  it("reads the textures the map carries, and looks for the rest in WADs", () => {
    const own = embeddedTextures(bsp);
    expect([...own.keys()]).toEqual(["sand", "djcredit2", "white"]);
    expect(own.get("sand")?.palette.subarray(3, 6)).toEqual(Uint8Array.from([200, 160, 90]));
    expect(loadTextures(bsp, ["sand", "wadtex"], []).missing).toEqual(["wadtex"]);
  });

  it("refuses what isn't a BSP version 30 map", () => {
    expect(() => readLevel(new Uint8Array(200))).toThrow(/not a BSP version 30/);
    expect(readMiptex(new Uint8Array(10), 0)).toBeUndefined();
  });

  it("leaves out a mapper's sealed-off credits and the plain white box around them, and nothing else", () => {
    const faces = readFaces(
      fixtureBsp(
        [
          { points: floor(0, 0, 64, 0), normal: [0, 0, 1], texture: "sand" },
          { points: floor(0, 0, 64, 0), normal: [0, 0, 1], texture: "white" },
          { points: floor(2000, 2000, 64, 0), normal: [0, 0, 1], texture: "djcredit2" },
          { points: floor(2064, 2000, 64, 0), normal: [0, 0, 1], texture: "white" },
        ],
        textures,
        entities,
      ),
    ).faces;
    expect(withoutCredits(faces).map((f) => `${f.texture}@${f.points[0]?.[0]}`)).toEqual(["sand@0", "white@0"]);
  });
});
