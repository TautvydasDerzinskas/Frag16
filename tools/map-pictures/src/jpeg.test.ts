import { describe, expect, it } from "vitest";
import {
  AC_CHROMA,
  AC_LUMA,
  DC_CHROMA,
  DC_LUMA,
  encodeJpeg,
  forwardDct,
  type HuffmanSpec,
  huffmanCodes,
  LUMA_QUANT,
  scaleQuant,
  ZIGZAG,
} from "./jpeg";

/**
 * A baseline decoder for what encodeJpeg writes (4:2:0, one scan), to check that the pixels come back: an
 * independent reading of the same standard, kept to the test.
 */
function decode(jpeg: Uint8Array): { width: number; height: number; rgb: Uint8Array } {
  const quant: number[][] = [];
  const tables = new Map<number, Map<string, number>>();
  let width = 0;
  let height = 0;
  let at = 2;
  let scan = 0;
  while (at < jpeg.length) {
    const marker = jpeg[at + 1]!;
    const length = (jpeg[at + 2]! << 8) | jpeg[at + 3]!;
    const body = jpeg.subarray(at + 4, at + 2 + length);
    if (marker === 0xdb)
      for (let i = 0; i < body.length; i += 65) quant[body[i]!] = Array.from(body.subarray(i + 1, i + 65));
    if (marker === 0xc0) {
      height = (body[1]! << 8) | body[2]!;
      width = (body[3]! << 8) | body[4]!;
    }
    if (marker === 0xc4) {
      for (let i = 0; i < body.length;) {
        const id = body[i]!;
        const counts = Array.from(body.subarray(i + 1, i + 17));
        const total = counts.reduce((a, b) => a + b, 0);
        const spec: HuffmanSpec = { counts, symbols: Array.from(body.subarray(i + 17, i + 17 + total)) };
        const lookup = new Map<string, number>();
        for (const [symbol, { code, length: bits }] of huffmanCodes(spec))
          lookup.set(code.toString(2).padStart(bits, "0"), symbol);
        tables.set(id, lookup);
        i += 17 + total;
      }
    }
    if (marker === 0xda) {
      scan = at + 2 + length;
      break;
    }
    at += 2 + length;
  }
  // The entropy-coded bits, with the stuffed zero bytes taken out.
  const bits: number[] = [];
  for (let i = scan; i < jpeg.length - 2; i++) {
    const byte = jpeg[i]!;
    for (let b = 7; b >= 0; b--) bits.push((byte >> b) & 1);
    if (byte === 0xff) i++;
  }
  let bit = 0;
  const read = (n: number) => {
    let v = 0;
    for (let i = 0; i < n; i++) v = (v << 1) | bits[bit++]!;
    return v;
  };
  const symbol = (table: Map<string, number>) => {
    let code = "";
    while (code.length <= 16) {
      code += String(bits[bit++]);
      const found = table.get(code);
      if (found !== undefined) return found;
    }
    throw new Error("bad Huffman code");
  };
  const extend = (v: number, size: number) => (size && v < 1 << (size - 1) ? v - (1 << size) + 1 : v);
  const idct = (coefficients: number[]) => {
    const out = new Float32Array(64);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        let sum = 0;
        for (let v = 0; v < 8; v++)
          for (let u = 0; u < 8; u++)
            sum +=
              (u ? 1 : Math.SQRT1_2) *
              (v ? 1 : Math.SQRT1_2) *
              coefficients[v * 8 + u]! *
              Math.cos(((2 * x + 1) * u * Math.PI) / 16) *
              Math.cos(((2 * y + 1) * v * Math.PI) / 16);
        out[y * 8 + x] = sum / 4;
      }
    return out;
  };
  const block = (dc: Map<string, number>, ac: Map<string, number>, q: number[], previous: number) => {
    const natural = Array.from({ length: 64 }, () => 0);
    const size = symbol(dc);
    const value = previous + extend(read(size), size);
    natural[0] = value * q[0]!;
    for (let k = 1; k < 64;) {
      const rs = symbol(ac);
      if (rs === 0) break;
      k += rs >> 4;
      const s = rs & 15;
      // The tables are stored in zigzag order too.
      if (s) natural[ZIGZAG[k]!] = extend(read(s), s) * q[k]!;
      k++;
    }
    return { samples: idct(natural), dc: value };
  };
  const planes = [new Float32Array(width * height), new Float32Array(width * height), new Float32Array(width * height)];
  const dcs = [0, 0, 0];
  for (let my = 0; my < height; my += 16)
    for (let mx = 0; mx < width; mx += 16) {
      for (const [bx, by] of [
        [0, 0],
        [8, 0],
        [0, 8],
        [8, 8],
      ]) {
        const { samples, dc } = block(tables.get(0x00)!, tables.get(0x10)!, quant[0]!, dcs[0]!);
        dcs[0] = dc;
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) {
            const px = mx + bx! + x;
            const py = my + by! + y;
            if (px < width && py < height) planes[0]![py * width + px] = samples[y * 8 + x]! + 128;
          }
      }
      for (const c of [1, 2]) {
        const { samples, dc } = block(tables.get(0x01)!, tables.get(0x11)!, quant[1]!, dcs[c]!);
        dcs[c] = dc;
        for (let y = 0; y < 16; y++)
          for (let x = 0; x < 16; x++) {
            const px = mx + x;
            const py = my + y;
            if (px < width && py < height) planes[c]![py * width + px] = samples[(y >> 1) * 8 + (x >> 1)]!;
          }
      }
    }
  const rgb = new Uint8Array(width * height * 3);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  for (let i = 0; i < width * height; i++) {
    const [Y, Cb, Cr] = [planes[0]![i]!, planes[1]![i]!, planes[2]![i]!];
    rgb[i * 3] = clamp(Y + 1.402 * Cr);
    rgb[i * 3 + 1] = clamp(Y - 0.344136 * Cb - 0.714136 * Cr);
    rgb[i * 3 + 2] = clamp(Y + 1.772 * Cb);
  }
  return { width, height, rgb };
}

/** A test card: a horizontal gradient in red, a vertical one in green, and blue in squares. */
function card(width: number, height: number): Uint8Array {
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      rgb[i] = Math.round((x / Math.max(1, width - 1)) * 255);
      rgb[i + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      rgb[i + 2] = ((x >> 3) + (y >> 3)) % 2 ? 200 : 40;
    }
  return rgb;
}

describe("the JPEG encoder", () => {
  it("scales the quantization tables for quality as libjpeg does", () => {
    expect(scaleQuant(LUMA_QUANT, 50)).toEqual(LUMA_QUANT);
    expect(scaleQuant(LUMA_QUANT, 100).every((v) => v === 1)).toBe(true);
    expect(scaleQuant(LUMA_QUANT, 75)[0]).toBe(8);
    expect(scaleQuant(LUMA_QUANT, 1).every((v) => v <= 255)).toBe(true);
  });

  it("uses the standard's Huffman tables, with their known codes", () => {
    for (const spec of [DC_LUMA, DC_CHROMA, AC_LUMA, AC_CHROMA])
      expect(spec.counts.reduce((a, b) => a + b, 0)).toBe(spec.symbols.length);
    const dc = huffmanCodes(DC_LUMA);
    expect(dc.get(0)).toEqual({ code: 0b00, length: 2 });
    expect(dc.get(6)).toEqual({ code: 0b1110, length: 4 });
    const ac = huffmanCodes(AC_LUMA);
    expect(ac.get(0x00)).toEqual({ code: 0b1010, length: 4 }); // end of block
    expect(ac.get(0xf0)).toEqual({ code: 0b11111111001, length: 11 }); // sixteen zeros
  });

  it("puts all of a flat block in its DC coefficient", () => {
    const coefficients = forwardDct(new Float32Array(64).fill(10));
    expect(coefficients[0]).toBeCloseTo(80, 4);
    for (let k = 1; k < 64; k++) expect(Math.abs(coefficients[k]!)).toBeLessThan(1e-4);
  });

  it("writes a baseline JFIF file of the given size, with every 0xFF in the scan stuffed", () => {
    const jpeg = encodeJpeg(card(20, 13), 20, 13, 70);
    expect([...jpeg.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe0]);
    expect([...jpeg.subarray(-2)]).toEqual([0xff, 0xd9]);
    const marker = (code: number) => jpeg.findIndex((byte, i) => byte === 0xff && jpeg[i + 1] === code);
    const sof = marker(0xc0);
    expect([(jpeg[sof + 5]! << 8) | jpeg[sof + 6]!, (jpeg[sof + 7]! << 8) | jpeg[sof + 8]!]).toEqual([13, 20]);
    const sos = marker(0xda);
    const unstuffed: number[] = [];
    for (let i = sos + 2 + ((jpeg[sos + 2]! << 8) | jpeg[sos + 3]!); i < jpeg.length - 2; i++)
      if (jpeg[i] === 0xff && jpeg[++i] !== 0) unstuffed.push(i);
    expect(unstuffed).toEqual([]);
  });

  it("gives back the picture it was given, within what the quality allows", () => {
    for (const [width, height] of [
      [64, 48],
      [37, 21],
    ] as const) {
      const rgb = card(width, height);
      const decoded = decode(encodeJpeg(rgb, width, height, 90));
      expect([decoded.width, decoded.height]).toEqual([width, height]);
      let error = 0;
      for (let i = 0; i < rgb.length; i++) error += Math.abs(rgb[i]! - decoded.rgb[i]!);
      expect(error / rgb.length).toBeLessThan(6);
    }
  });

  it("refuses pixels that don't match the size", () => {
    expect(() => encodeJpeg(new Uint8Array(10), 2, 2, 70)).toThrow(/don't match/);
  });
});
