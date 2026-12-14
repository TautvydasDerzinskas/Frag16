// A frame scaled down to a picture's size by averaging the pixels each output pixel covers.
import type { Frame } from "./raster";

/** contain: all of the frame, with the background around it; cover: the frame fills the picture, its edges cropped. */
export type Fit = "contain" | "cover";

export type Rgb = readonly [number, number, number];

/** The frame at `width` × `height`, as 8-bit RGB, with `background` where nothing was drawn. */
export function resample(frame: Frame, width: number, height: number, fit: Fit, background: Rgb): Uint8Array {
  const out = new Uint8Array(width * height * 3);
  // Frame pixels per output pixel, and where the picture's corner falls on the frame.
  const s =
    fit === "contain"
      ? Math.max(frame.width / width, frame.height / height)
      : Math.min(frame.width / width, frame.height / height);
  const offX = (width * s - frame.width) / 2;
  const offY = (height * s - frame.height) / 2;
  const bg = background.map((v) => v / 255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx0 = x * s - offX;
      const sy0 = y * s - offY;
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let yy = Math.floor(sy0); yy < Math.ceil(sy0 + s); yy++) {
        for (let xx = Math.floor(sx0); xx < Math.ceil(sx0 + s); xx++) {
          n++;
          const i = yy * frame.width + xx;
          if (xx < 0 || yy < 0 || xx >= frame.width || yy >= frame.height || !frame.covered[i]) {
            r += bg[0]!;
            g += bg[1]!;
            b += bg[2]!;
          } else {
            r += frame.color[i * 3]!;
            g += frame.color[i * 3 + 1]!;
            b += frame.color[i * 3 + 2]!;
          }
        }
      }
      const o = (y * width + x) * 3;
      out[o] = byte(r / n);
      out[o + 1] = byte(g / n);
      out[o + 2] = byte(b / n);
    }
  }
  return out;
}

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
