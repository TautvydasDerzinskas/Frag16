import { describe, expect, it } from "vitest";
import { DEFAULT_SPRAY, fitSquare, logoName, logoPath, readLogo, Spray, sprayRgb, tintLogo } from "./spray";

/** An uncompressed 8-bit BMP whose palette entry i is grey i, rows stored bottom first (or top first when `topDown`). */
function bmp(rows: number[][], { topDown = false, bits = 8 } = {}): Uint8Array {
  const height = rows.length;
  const width = rows[0]!.length;
  const stride = Math.ceil(width / 4) * 4;
  const pixels = 54 + 256 * 4;
  const bytes = new Uint8Array(pixels + stride * height);
  const view = new DataView(bytes.buffer);
  bytes.set([0x42, 0x4d]);
  view.setUint32(2, bytes.length, true);
  view.setUint32(10, pixels, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, topDown ? -height : height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, bits, true);
  for (let i = 0; i < 256; i++) bytes.set([i, i, i, 0], 54 + i * 4);
  rows.forEach((row, y) => bytes.set(row, pixels + stride * (topDown ? y : height - 1 - y)));
  return bytes;
}

describe("the game's logos", () => {
  it("reads an 8-bit BMP's greys, top row first, whichever way its rows are stored", () => {
    const rows = [
      [0, 255, 10],
      [20, 30, 40],
    ];
    const expected = { width: 3, height: 2, grey: Uint8Array.from([0, 255, 10, 20, 30, 40]) };
    expect(readLogo(bmp(rows))).toEqual(expected);
    expect(readLogo(bmp(rows, { topDown: true }))).toEqual(expected);
  });

  it("refuses anything but an uncompressed 8-bit BMP", () => {
    expect(readLogo(new TextEncoder().encode("<!doctype html><title>Not found</title>".padEnd(80)))).toBeUndefined();
    expect(readLogo(bmp([[1, 2]], { bits: 24 }))).toBeUndefined();
    expect(readLogo(bmp([[1, 2]]).slice(0, 60))).toBeUndefined();
  });

  it("colours a logo: the colour everywhere, as opaque as the logo is bright", () => {
    const logo = { width: 2, height: 1, grey: Uint8Array.from([0, 200]) };
    expect([...tintLogo(logo, sprayRgb("orange"))]).toEqual([255, 120, 24, 0, 255, 120, 24, 200]);
  });

  it("names the logos for people and finds them in the game folder", () => {
    expect(logoName("8ball1")).toBe("8ball");
    expect(logoName("peace2")).toBe("peace 2");
    expect(logoName("alien_hd")).toBe("alien hd");
    expect(logoName("v_1")).toBe("v");
    expect(logoPath("lambda")).toBe("valve/logos/lambda.bmp");
  });
});

describe("the player's spray", () => {
  it("fits a picture whole into the spray's square, centred", () => {
    expect(fitSquare(256, 128)).toEqual({ x: 0, y: 32, w: 128, h: 64 });
    expect(fitSquare(100, 400, 64)).toEqual({ x: 24, y: 0, w: 16, h: 64 });
    expect(fitSquare(1, 1)).toEqual({ x: 0, y: 0, w: 128, h: 128 });
  });

  it("is one of Frag16's sprays, a logo in a colour, or the player's picture", () => {
    expect(Spray.parse(DEFAULT_SPRAY)).toEqual({ kind: "frag16", art: "winged-ak" });
    expect(Spray.safeParse({ kind: "frag16", art: "headshot" }).success).toBe(true);
    expect(Spray.safeParse({ kind: "frag16", art: "no-such-spray" }).success).toBe(false);
    expect(Spray.safeParse({ kind: "logo", logo: "lambda", colour: "orange" }).success).toBe(true);
    expect(Spray.safeParse({ kind: "logo", logo: "lambda", colour: "pink" }).success).toBe(false);
    expect(Spray.safeParse({ kind: "picture" }).success).toBe(true);
  });
});
