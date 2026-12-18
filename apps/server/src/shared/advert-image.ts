// Turns a picture a host chose into an advertisement sprite: checks the pixels, fits them to the largest size the
// engine takes, reduces the colours and writes the .spr. Pure, so the browser can fit and the server can check.
import { quantize, type QuantizeOptions, type Rgba } from './quantize.ts'
import { spriteTypes, writeSprite, type SpriteFormat } from './sprite.ts'

/** The largest advertisement sprite. */
export const ADVERT_MAX_WIDTH = 256
export const ADVERT_MAX_HEIGHT = 128

/** A picture from the page may be bigger than a sprite before it is fitted. */
export const ADVERT_MAX_INPUT_SIDE = 8192

export class AdvertImageError extends Error {}

function whole(name: string, value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) {
    throw new AdvertImageError(`The picture's ${name} must be a whole number from 1 to ${max}.`)
  }
  return value
}

/** Checks pixel data from an untrusted caller: sizes in range, whole numbers and exactly 4 bytes per pixel. */
export function checkImage(input: unknown, maxSide = ADVERT_MAX_INPUT_SIDE): Rgba {
  if (typeof input !== 'object' || input === null) throw new AdvertImageError('The picture is missing.')
  const { width, height, data } = input as Record<string, unknown>
  const w = whole('width', width, maxSide)
  const h = whole('height', height, maxSide)
  if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray)) {
    throw new AdvertImageError('The picture needs raw RGBA bytes.')
  }
  if (data.length !== w * h * 4) throw new AdvertImageError('The picture has the wrong number of bytes for its size.')
  return { width: w, height: h, data }
}

/** The size `width` x `height` shrinks to inside the box, keeping its shape. Never enlarges. */
export function fitSize(
  width: number,
  height: number,
  maxWidth = ADVERT_MAX_WIDTH,
  maxHeight = ADVERT_MAX_HEIGHT
): { width: number; height: number } {
  const scale = Math.min(1, maxWidth / width, maxHeight / height)
  return {
    width: Math.max(1, Math.min(maxWidth, Math.round(width * scale))),
    height: Math.max(1, Math.min(maxHeight, Math.round(height * scale)))
  }
}

/** Resizes by averaging the source pixels each new pixel covers, weighted by alpha so see-through edges stay clean. */
export function resize(image: Rgba, width: number, height: number): Rgba {
  if (width === image.width && height === image.height) return image
  const out = new Uint8Array(width * height * 4)
  const sx = image.width / width
  const sy = image.height / height
  for (let y = 0; y < height; y++) {
    const y0 = y * sy
    const y1 = y0 + sy
    for (let x = 0; x < width; x++) {
      const x0 = x * sx
      const x1 = x0 + sx
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let area = 0
      for (let py = Math.floor(y0); py < Math.min(image.height, Math.ceil(y1)); py++) {
        const wy = Math.min(py + 1, y1) - Math.max(py, y0)
        for (let px = Math.floor(x0); px < Math.min(image.width, Math.ceil(x1)); px++) {
          const weight = wy * (Math.min(px + 1, x1) - Math.max(px, x0))
          const at = (py * image.width + px) * 4
          const alpha = image.data[at + 3]! * weight
          r += image.data[at]! * alpha
          g += image.data[at + 1]! * alpha
          b += image.data[at + 2]! * alpha
          a += alpha
          area += weight
        }
      }
      const to = (y * width + x) * 4
      if (a > 0) {
        out[to] = Math.round(r / a)
        out[to + 1] = Math.round(g / a)
        out[to + 2] = Math.round(b / a)
      }
      out[to + 3] = Math.round(a / area)
    }
  }
  return { width, height, data: out }
}

/** Fits a picture into the largest advertisement size. */
export function fitImage(image: Rgba, maxWidth = ADVERT_MAX_WIDTH, maxHeight = ADVERT_MAX_HEIGHT): Rgba {
  const size = fitSize(image.width, image.height, maxWidth, maxHeight)
  return resize(image, size.width, size.height)
}

export type AdvertSprite = { bytes: Uint8Array; width: number; height: number; transparent: boolean; colors: number }

/** An oriented sprite of the picture: see-through format when it has transparent pixels, solid otherwise. */
export function imageToSprite(
  image: Rgba,
  options: QuantizeOptions & { maxWidth?: number; maxHeight?: number } = {}
): AdvertSprite {
  const fitted = fitImage(checkImage(image), options.maxWidth, options.maxHeight)
  const { palette, indices, transparent, colors } = quantize(fitted, options)
  const format: SpriteFormat = transparent ? 'alphatest' : 'normal'
  const bytes = writeSprite({
    width: fitted.width,
    height: fitted.height,
    frames: [indices],
    palette,
    type: spriteTypes.oriented,
    format
  })
  return { bytes, width: fitted.width, height: fitted.height, transparent, colors }
}
