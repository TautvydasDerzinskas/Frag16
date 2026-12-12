// Decodes the game's TGA images (true colour, 24 or 32 bits, plain or run-length encoded) into RGBA pixels, for the
// buy and team screens. The stock buy-menu pictures are 32-bit, uncompressed and stored bottom-up.

export type Rgba = { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> };

export function decodeTga(bytes: Uint8Array): Rgba {
  if (bytes.length < 18) throw new Error("Not a TGA image.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const idLength = bytes[0]!;
  const colourMap = bytes[1]!;
  const type = bytes[2]!;
  const width = view.getUint16(12, true);
  const height = view.getUint16(14, true);
  const depth = bytes[16]!;
  const topDown = (bytes[17]! & 0x20) !== 0;
  if (colourMap !== 0 || (type !== 2 && type !== 10) || (depth !== 24 && depth !== 32) || !width || !height) {
    throw new Error(`Unsupported TGA (type ${type}, ${depth} bits).`);
  }
  const size = depth / 8;
  const pixels = width * height;
  const data = new Uint8ClampedArray(pixels * 4);
  let at = 18 + idLength;
  const put = (pixel: number) => {
    // TGA stores BGR(A); rows run bottom to top unless the top-down flag is set.
    const x = pixel % width;
    const row = Math.floor(pixel / width);
    const o = ((topDown ? row : height - 1 - row) * width + x) * 4;
    data[o] = bytes[at + 2]!;
    data[o + 1] = bytes[at + 1]!;
    data[o + 2] = bytes[at]!;
    data[o + 3] = size === 4 ? bytes[at + 3]! : 255;
  };
  if (type === 2) {
    if (at + pixels * size > bytes.length) throw new Error("TGA image is cut short.");
    for (let p = 0; p < pixels; p++, at += size) put(p);
  } else {
    for (let p = 0; p < pixels;) {
      if (at >= bytes.length) throw new Error("TGA image is cut short.");
      const header = bytes[at++]!;
      const count = (header & 0x7f) + 1;
      if (header & 0x80) {
        for (let i = 0; i < count && p < pixels; i++) put(p++);
        at += size;
      } else {
        for (let i = 0; i < count && p < pixels; i++, at += size) put(p++);
      }
    }
  }
  return { width, height, data };
}
