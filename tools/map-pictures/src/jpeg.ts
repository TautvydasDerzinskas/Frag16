// A baseline JPEG encoder (JFIF, 4:2:0 chroma, the standard's example quantization and Huffman tables, scaled for
// quality as libjpeg does), so the tool needs nothing beyond Node.

/** The order coefficients are written in: the natural (row-major) index of each zigzag position. */
export const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47,
  55, 62, 63,
];

/** The standard's example quantization tables (Annex K.1), in natural order. */
export const LUMA_QUANT = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51,
  87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99,
];
export const CHROMA_QUANT = [
  17,
  18,
  24,
  47,
  99,
  99,
  99,
  99,
  18,
  21,
  26,
  66,
  99,
  99,
  99,
  99,
  24,
  26,
  56,
  99,
  99,
  99,
  99,
  99,
  47,
  66,
  99,
  99,
  99,
  99,
  99,
  99,
  ...Array.from({ length: 32 }, () => 99),
];

/** A Huffman table as a JPEG stores it: how many codes of each length from 1 to 16 bits, and their symbols in order. */
export type HuffmanSpec = { counts: number[]; symbols: number[] };

// The standard's typical Huffman tables (Annex K.3).
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const DC_LUMA: HuffmanSpec = { counts: [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], symbols: range(12) };
export const DC_CHROMA: HuffmanSpec = { counts: [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], symbols: range(12) };
export const AC_LUMA: HuffmanSpec = {
  counts: [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d],
  symbols: [
    0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14,
    0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09,
    0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a,
    0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65,
    0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88,
    0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9,
    0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca,
    0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea,
    0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
  ],
};
export const AC_CHROMA: HuffmanSpec = {
  counts: [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77],
  symbols: [
    0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71, 0x13, 0x22, 0x32,
    0x81, 0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0, 0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16,
    0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39,
    0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64,
    0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86,
    0x87, 0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
    0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8,
    0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9,
    0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
  ],
};

/** A quantization table scaled for `quality` (1 to 100) the way libjpeg scales it; 50 is the table as given. */
export function scaleQuant(table: readonly number[], quality: number): number[] {
  const q = Math.min(100, Math.max(1, Math.round(quality)));
  const scale = q < 50 ? 5000 / q : 200 - 2 * q;
  return table.map((v) => Math.min(255, Math.max(1, Math.floor((v * scale + 50) / 100))));
}

/** Each symbol's code and its length in bits, from a table's counts (canonical Huffman codes). */
export function huffmanCodes(spec: HuffmanSpec): Map<number, { code: number; length: number }> {
  const codes = new Map<number, { code: number; length: number }>();
  let code = 0;
  let k = 0;
  for (let length = 1; length <= 16; length++) {
    for (let i = 0; i < (spec.counts[length - 1] ?? 0); i++) codes.set(spec.symbols[k++]!, { code: code++, length });
    code <<= 1;
  }
  return codes;
}

// DCT basis: C(u) / 2 · cos((2x + 1) uπ / 16).
const BASIS = Array.from({ length: 64 }, (_, i) => {
  const u = i >> 3;
  const x = i & 7;
  return ((u === 0 ? Math.SQRT1_2 : 1) / 2) * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
});

/** The 8 × 8 forward DCT of a block of samples already shifted to centre on 0, in natural order. */
export function forwardDct(block: Float32Array): Float32Array {
  const rows = new Float32Array(64);
  for (let y = 0; y < 8; y++) {
    for (let u = 0; u < 8; u++) {
      let sum = 0;
      for (let x = 0; x < 8; x++) sum += BASIS[u * 8 + x]! * block[y * 8 + x]!;
      rows[y * 8 + u] = sum;
    }
  }
  const out = new Float32Array(64);
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let sum = 0;
      for (let y = 0; y < 8; y++) sum += BASIS[v * 8 + y]! * rows[y * 8 + u]!;
      out[v * 8 + u] = sum;
    }
  }
  return out;
}

/** Writes bits most significant first, stuffing a zero byte after each 0xFF as the entropy-coded data requires. */
class BitWriter {
  private bytes: number[] = [];
  private buffer = 0;
  private count = 0;

  write(code: number, length: number): void {
    for (let i = length - 1; i >= 0; i--) {
      this.buffer = (this.buffer << 1) | ((code >> i) & 1);
      if (++this.count === 8) {
        this.bytes.push(this.buffer);
        if (this.buffer === 0xff) this.bytes.push(0);
        this.buffer = 0;
        this.count = 0;
      }
    }
  }

  /** Pads the last byte with ones and returns everything written. */
  finish(): number[] {
    if (this.count > 0) this.write((1 << (8 - this.count)) - 1, 8 - this.count);
    return this.bytes;
  }
}

/** A value's size category and the bits that follow its code (negative values as their ones' complement). */
function magnitude(value: number): { size: number; bits: number } {
  const abs = Math.abs(value);
  const size = abs === 0 ? 0 : 32 - Math.clz32(abs);
  return { size, bits: value < 0 ? value + (1 << size) - 1 : value };
}

type Tables = {
  quant: number[];
  dc: Map<number, { code: number; length: number }>;
  ac: Map<number, { code: number; length: number }>;
};

function put(out: BitWriter, codes: Map<number, { code: number; length: number }>, symbol: number): void {
  const entry = codes.get(symbol);
  if (!entry) throw new Error(`no Huffman code for ${symbol}`);
  out.write(entry.code, entry.length);
}

/** Codes one block: the DC as a difference from the last block's, then the AC run lengths. Returns its DC. */
function encodeBlock(out: BitWriter, block: Float32Array, tables: Tables, previousDc: number): number {
  const coefficients = forwardDct(block);
  const q = new Int32Array(64);
  for (let k = 0; k < 64; k++) q[k] = Math.round(coefficients[ZIGZAG[k]!]! / tables.quant[ZIGZAG[k]!]!);
  const dc = q[0]!;
  const diff = magnitude(dc - previousDc);
  put(out, tables.dc, diff.size);
  if (diff.size) out.write(diff.bits, diff.size);
  let run = 0;
  for (let k = 1; k < 64; k++) {
    const value = q[k]!;
    if (value === 0) {
      run++;
      continue;
    }
    for (; run > 15; run -= 16) put(out, tables.ac, 0xf0); // sixteen zeros
    const ac = magnitude(value);
    put(out, tables.ac, (run << 4) | ac.size);
    out.write(ac.bits, ac.size);
    run = 0;
  }
  if (run > 0) put(out, tables.ac, 0x00); // the rest are zeros
  return dc;
}

function segment(marker: number, body: number[]): number[] {
  const length = body.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...body];
}

function huffmanSegment(): number[] {
  const body: number[] = [];
  for (const [id, spec] of [
    [0x00, DC_LUMA],
    [0x10, AC_LUMA],
    [0x01, DC_CHROMA],
    [0x11, AC_CHROMA],
  ] as const)
    body.push(id, ...spec.counts, ...spec.symbols);
  return segment(0xc4, body);
}

/** `rgb` (8-bit, row by row, `width` × `height`) as a baseline JPEG at `quality` from 1 to 100. */
export function encodeJpeg(rgb: Uint8Array, width: number, height: number, quality: number): Uint8Array {
  if (rgb.length !== width * height * 3) throw new Error("the pixels don't match the size");
  if (width < 1 || height < 1 || width > 65535 || height > 65535) throw new Error("unsupported size");
  const luma: Tables = { quant: scaleQuant(LUMA_QUANT, quality), dc: huffmanCodes(DC_LUMA), ac: huffmanCodes(AC_LUMA) };
  const chroma: Tables = {
    quant: scaleQuant(CHROMA_QUANT, quality),
    dc: huffmanCodes(DC_CHROMA),
    ac: huffmanCodes(AC_CHROMA),
  };

  // YCbCr planes, centred on 0 (JFIF's conversion).
  const Y = new Float32Array(width * height);
  const Cb = new Float32Array(width * height);
  const Cr = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const r = rgb[i * 3]!;
    const g = rgb[i * 3 + 1]!;
    const b = rgb[i * 3 + 2]!;
    Y[i] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
    Cb[i] = -0.168736 * r - 0.331264 * g + 0.5 * b;
    Cr[i] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }
  // Past the right and bottom edges, the last column and row repeat.
  const at = (x: number, y: number) => Math.min(y, height - 1) * width + Math.min(x, width - 1);

  const out = new BitWriter();
  const block = new Float32Array(64);
  let dcY = 0;
  let dcCb = 0;
  let dcCr = 0;
  // Each 16 × 16 MCU: four luma blocks, then one block each of Cb and Cr averaged over 2 × 2 pixels.
  for (let my = 0; my < height; my += 16) {
    for (let mx = 0; mx < width; mx += 16) {
      for (const [bx, by] of [
        [0, 0],
        [8, 0],
        [0, 8],
        [8, 8],
      ] as const) {
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) block[y * 8 + x] = Y[at(mx + bx + x, my + by + y)]!;
        dcY = encodeBlock(out, block, luma, dcY);
      }
      for (const [plane, which] of [
        [Cb, 0],
        [Cr, 1],
      ] as const) {
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) {
            const sx = mx + x * 2;
            const sy = my + y * 2;
            block[y * 8 + x] =
              (plane[at(sx, sy)]! + plane[at(sx + 1, sy)]! + plane[at(sx, sy + 1)]! + plane[at(sx + 1, sy + 1)]!) / 4;
          }
        }
        if (which === 0) dcCb = encodeBlock(out, block, chroma, dcCb);
        else dcCr = encodeBlock(out, block, chroma, dcCr);
      }
    }
  }

  const jfif = [0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const quant = [0x00, ...ZIGZAG.map((k) => luma.quant[k]!), 0x01, ...ZIGZAG.map((k) => chroma.quant[k]!)];
  const frame = [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const scan = [3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0];
  return Uint8Array.from([
    0xff,
    0xd8,
    ...segment(0xe0, jfif),
    ...segment(0xdb, quant),
    ...segment(0xc0, frame),
    ...huffmanSegment(),
    ...segment(0xda, scan),
    ...out.finish(),
    0xff,
    0xd9,
  ]);
}
