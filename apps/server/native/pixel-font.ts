// A 5x7 bitmap font, small pixel icons and the Reticle 16 mark, drawn into RGBA pictures. Used to build sprites.
import type { Rgba } from '../src/shared/quantize.ts'

export const GLYPH_WIDTH = 5
export const GLYPH_HEIGHT = 7
export const GLYPH_ADVANCE = 6

/** Each glyph is 7 rows of 5 bits, the left pixel being the highest bit. */
export const glyphs: Record<string, readonly number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [30, 1, 1, 14, 1, 1, 30],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  '.': [0, 0, 0, 0, 0, 0, 4],
  '·': [0, 0, 0, 4, 0, 0, 0],
  ':': [0, 4, 0, 0, 0, 4, 0],
  '-': [0, 0, 0, 31, 0, 0, 0],
  '/': [1, 1, 2, 4, 8, 16, 16],
  '>': [16, 8, 4, 2, 4, 8, 16],
  ' ': [0, 0, 0, 0, 0, 0, 0]
}

/** 7x7 icons, `#` being a lit pixel. */
export const icons = {
  crosshair: ['...#...', '...#...', '.......', '##.#.##', '.......', '...#...', '...#...'],
  respawn: ['.#####.', '#.....#', '#...###', '#....#.', '#.....#', '#.....#', '.#####.'],
  ladder: ['#.....#', '#.....#', '#######', '#.....#', '#######', '#.....#', '#.....#'],
  skull: ['.#####.', '#######', '##.#.##', '#######', '.#####.', '.#.#.#.', '.#####.'],
  crown: ['#..#..#', '##.#.##', '#######', '#######', '#######', '.#####.', '.......'],
  star: ['...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '##...##']
} as const satisfies Record<string, readonly string[]>
export type IconName = keyof typeof icons
export const ICON_SIZE = 7

export type Color = readonly [number, number, number]

export function createCanvas(width: number, height: number, fill: Color): Rgba {
  const data = new Uint8Array(width * height * 4)
  for (let pixel = 0; pixel < width * height; pixel++) data.set([fill[0], fill[1], fill[2], 255], pixel * 4)
  return { width, height, data }
}

/** Fills a rectangle, clipped to the picture. */
export function fillRect(canvas: Rgba, x: number, y: number, w: number, h: number, color: Color): void {
  const x0 = Math.max(0, Math.round(x))
  const y0 = Math.max(0, Math.round(y))
  const x1 = Math.min(canvas.width, Math.round(x + w))
  const y1 = Math.min(canvas.height, Math.round(y + h))
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) canvas.data.set([color[0], color[1], color[2], 255], (py * canvas.width + px) * 4)
  }
}

export function textWidth(text: string, scale: number): number {
  return text.length === 0 ? 0 : text.length * GLYPH_ADVANCE * scale - scale
}

/** Draws upper-case text; a character the font lacks is drawn as a space. */
export function drawText(canvas: Rgba, text: string, x: number, y: number, scale: number, color: Color): void {
  let left = x
  for (const character of text) {
    const rows = glyphs[character] ?? glyphs[' ']!
    for (let row = 0; row < GLYPH_HEIGHT; row++) {
      for (let column = 0; column < GLYPH_WIDTH; column++) {
        if ((rows[row]! >> (GLYPH_WIDTH - 1 - column)) & 1) {
          fillRect(canvas, left + column * scale, y + row * scale, scale, scale, color)
        }
      }
    }
    left += GLYPH_ADVANCE * scale
  }
}

export function drawIcon(canvas: Rgba, name: IconName, x: number, y: number, scale: number, color: Color): void {
  icons[name].forEach((row, r) => {
    for (let c = 0; c < row.length; c++) if (row[c] === '#') fillRect(canvas, x + c * scale, y + r * scale, scale, scale, color)
  })
}

/** The Reticle 16 mark: a ring with four ticks and a centre dot, `radius` pixels (of `scale` size) across. */
export function drawMark(canvas: Rgba, cx: number, cy: number, radius: number, scale: number, color: Color): void {
  for (let py = -radius; py <= radius; py++) {
    for (let px = -radius; px <= radius; px++) {
      const distance = Math.hypot(px, py)
      const ring = Math.abs(distance - radius) < 0.75
      const tick = (Math.abs(px) <= 0.5 || Math.abs(py) <= 0.5) && distance > radius * 0.35 && distance < radius * 1.25
      if (ring || tick) fillRect(canvas, cx + px * scale, cy + py * scale, scale, scale, color)
    }
  }
  fillRect(canvas, cx, cy, scale, scale, color)
}
