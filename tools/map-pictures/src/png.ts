// PNG files, for pictures with see-through parts (a JPEG has none): 8-bit grey, grey and alpha, RGB or RGBA, each row
// filtered the way that leaves the least to store, deflated with Node's zlib.
import { crc32, deflateSync } from "node:zlib";

/** The PNG colour type for each number of channels a pixel has: grey, grey and alpha, RGB, RGBA. */
const COLOR_TYPE = { 1: 0, 2: 4, 3: 2, 4: 6 } as const;

export type Channels = keyof typeof COLOR_TYPE;

const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  const body = out.subarray(4, 8 + data.length);
  body.set(new TextEncoder().encode(type));
  body.set(data, 4);
  view.setUint32(8 + data.length, crc32(body));
  return out;
}

/** The Paeth predictor: whichever of left, up and up-left is closest to left + up - up-left. */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/**
 * Writes one row filtered with `filter` (0 none, 1 sub, 2 up, 3 average, 4 Paeth) into `out`, after the filter's
 * byte, and returns the sum of the residuals as signed bytes: the usual guess at how well the row will deflate.
 */
function filterRow(row: Uint8Array, above: Uint8Array | undefined, bpp: number, filter: number, out: Uint8Array) {
  out[0] = filter;
  let cost = 0;
  for (let i = 0; i < row.length; i++) {
    const left = i >= bpp ? row[i - bpp]! : 0;
    const up = above ? above[i]! : 0;
    const upLeft = above && i >= bpp ? above[i - bpp]! : 0;
    const predicted =
      filter === 1
        ? left
        : filter === 2
          ? up
          : filter === 3
            ? (left + up) >> 1
            : filter === 4
              ? paeth(left, up, upLeft)
              : 0;
    const residual = (row[i]! - predicted) & 0xff;
    out[i + 1] = residual;
    cost += residual < 128 ? residual : 256 - residual;
  }
  return cost;
}

/** `pixels`, `width` × `height`, row by row with `channels` bytes a pixel, as a PNG file. */
export function encodePng(pixels: Uint8Array, width: number, height: number, channels: Channels): Uint8Array {
  const stride = width * channels;
  if (pixels.length !== stride * height) throw new Error(`Expected ${stride * height} bytes, got ${pixels.length}.`);
  const raw = new Uint8Array((stride + 1) * height);
  const best = new Uint8Array(stride + 1);
  const trial = new Uint8Array(stride + 1);
  for (let y = 0; y < height; y++) {
    const row = pixels.subarray(y * stride, (y + 1) * stride);
    const above = y > 0 ? pixels.subarray((y - 1) * stride, y * stride) : undefined;
    let bestCost = Infinity;
    for (let filter = 0; filter <= 4; filter++) {
      const cost = filterRow(row, above, channels, filter, trial);
      if (cost < bestCost) {
        bestCost = cost;
        best.set(trial);
      }
    }
    raw.set(best, y * (stride + 1));
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, COLOR_TYPE[channels], 0, 0, 0], 8);
  const parts = [
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
