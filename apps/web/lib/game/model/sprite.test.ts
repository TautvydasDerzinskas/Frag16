import { describe, expect, it } from "vitest";
import { picturesFrom } from "./pictures";
import { parseHudList, parseSprite, SPRITE_FORMAT, spriteMask } from "./sprite";

/** A Half-Life sprite as the game's tools write it: the header, a palette, and one single frame of indexes. */
function sprite(
  format: number,
  width: number,
  height: number,
  pixels: number[],
  palette: number[][] = [
    [0, 0, 0],
    [255, 255, 255],
    [128, 64, 32],
  ],
): Uint8Array {
  const bytes = new Uint8Array(42 + palette.length * 3 + 20 + pixels.length);
  const view = new DataView(bytes.buffer);
  bytes.set(
    [..."IDSP"].map((c) => c.charCodeAt(0)),
    0,
  );
  view.setInt32(4, 2, true);
  view.setInt32(12, format, true);
  view.setInt32(20, width, true);
  view.setInt32(24, height, true);
  view.setInt32(28, 1, true);
  view.setInt16(40, palette.length, true);
  palette.forEach((rgb, i) => bytes.set(rgb, 42 + i * 3));
  const frame = 42 + palette.length * 3;
  view.setInt32(frame + 12, width, true);
  view.setInt32(frame + 16, height, true);
  bytes.set(pixels, frame + 20);
  return bytes;
}

describe("the game's sprites", () => {
  it("reads the palette and first frame of a sprite", () => {
    const parsed = parseSprite(sprite(SPRITE_FORMAT.additive, 3, 2, [0, 1, 2, 2, 1, 0]));
    expect(parsed.format).toBe(SPRITE_FORMAT.additive);
    expect(parsed.frame).toMatchObject({ width: 3, height: 2 });
    expect([...parsed.frame.pixels]).toEqual([0, 1, 2, 2, 1, 0]);
    expect([...parsed.palette.subarray(6, 9)]).toEqual([128, 64, 32]);
  });

  it("turns down anything that isn't a whole sprite", () => {
    const good = sprite(SPRITE_FORMAT.additive, 2, 2, [0, 1, 1, 0]);
    expect(() => parseSprite(new TextEncoder().encode("IDPO not a sprite at all, but long enough to read"))).toThrow(
      /Not a Half-Life sprite/,
    );
    expect(() => parseSprite(good.subarray(0, good.length - 1))).toThrow(/past the end/);
    expect(() => parseSprite(good.subarray(0, 50))).toThrow(/ends in its palette/);
    const group = good.slice();
    new DataView(group.buffer).setInt32(42 + 9, 1, true);
    expect(() => parseSprite(group)).toThrow(/group/);
  });

  it("cuts a HUD picture out in white, as opaque as the additive sprite is bright", () => {
    const parsed = parseSprite(sprite(SPRITE_FORMAT.additive, 3, 2, [0, 1, 2, 2, 1, 0]));
    const mask = spriteMask(parsed, { x: 1, y: 0, width: 2, height: 2 });
    expect(mask).toMatchObject({ width: 2, height: 2 });
    // Pixels 1, 2 / 1, 0: white, at 255, 128 / 255, 0.
    expect([...mask.data]).toEqual([255, 255, 255, 255, 255, 255, 255, 128, 255, 255, 255, 255, 255, 255, 255, 0]);
    expect(() => spriteMask(parsed, { x: 2, y: 0, width: 2, height: 1 })).toThrow(/edge/);
  });

  it("takes alpha from the index, or makes index 255 a hole, for the other formats", () => {
    const pixels = [0, 200, 255];
    const alpha = (format: number) =>
      [...spriteMask(parseSprite(sprite(format, 3, 1, pixels)), { x: 0, y: 0, width: 3, height: 1 }).data].filter(
        (_, i) => i % 4 === 3,
      );
    expect(alpha(SPRITE_FORMAT.indexAlpha)).toEqual([0, 200, 255]);
    expect(alpha(SPRITE_FORMAT.alphaTest)).toEqual([255, 255, 0]);
  });

  it("reads the game's HUD list for one screen size, as sprites/hud.txt writes it", () => {
    const list = parseHudList(
      [
        "215",
        "d_knife \t      \t\t320 640hud1\t192\t0\t48\t16",
        "d_knife \t      \t\t640 640hud1\t192\t0\t48\t16",
        "d_deagle\t\t\t640 640hud1\t224  \t16\t32\t16",
        "d_mac10\t\t\t\t640 640hud1\t109\t240\t34\t16\t",
        "d_bad\t640 ../escape 0 0 8 8",
        "d_short\t640 640hud1 0 0 8",
        "d_empty\t640 640hud1 0 0 0 16",
      ].join("\r\n"),
    );
    expect([...list.keys()]).toEqual(["d_knife", "d_deagle", "d_mac10"]);
    expect(list.get("d_deagle")).toEqual({ sprite: "640hud1", x: 224, y: 16, width: 32, height: 16 });
    expect(parseHudList("d_knife 320 320hud1 1 2 3 4", 320).get("d_knife")).toEqual({
      sprite: "320hud1",
      x: 1,
      y: 2,
      width: 3,
      height: 4,
    });
  });

  it("draws a HUD picture by its name, reading the list and each sprite once", async () => {
    const files: Record<string, Uint8Array> = {
      "cstrike/sprites/hud.txt": new TextEncoder().encode(
        "2\nd_knife 640 640hud1 0 0 2 1\nd_ak47 640 640hud1 1 1 2 1\nd_gone 640 640hud9 0 0 1 1\n",
      ),
      "cstrike/sprites/640hud1.spr": sprite(SPRITE_FORMAT.additive, 3, 2, [1, 1, 0, 0, 2, 2]),
    };
    const reads: string[] = [];
    const pictures = picturesFrom(
      async (path) => (reads.push(path), files[path]),
      async (p) => `${p.width}x${p.height}:${[...p.data].filter((_, i) => i % 4 === 3)}`,
    );
    expect(await pictures.hud("d_knife")).toBe("2x1:255,255");
    expect(await pictures.hud("d_ak47")).toBe("2x1:128,128");
    expect(await pictures.hud("d_knife")).toBe("2x1:255,255");
    expect(reads).toEqual(["cstrike/sprites/hud.txt", "cstrike/sprites/640hud1.spr"]);
    // A name the list lacks, or a sprite the files lack, gives nothing.
    expect(await pictures.hud("d_laser")).toBeUndefined();
    expect(await pictures.hud("d_gone")).toBeUndefined();
  });
});
