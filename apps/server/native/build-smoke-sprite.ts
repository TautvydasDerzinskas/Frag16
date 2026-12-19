import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PALETTE_SIZE, spriteTypes, writeSprite } from '../src/shared/sprite.ts'

const SIZE = 64
const FRAME_COUNT = 4
const ROOT = path.dirname(fileURLToPath(import.meta.url))

const blobs = [
  { x: -0.06, y: 0.02, width: 0.76, height: 0.7, weight: 1 },
  { x: -0.48, y: 0.02, width: 0.42, height: 0.46, weight: 0.62 },
  { x: 0.46, y: -0.12, width: 0.43, height: 0.5, weight: 0.66 },
  { x: -0.2, y: 0.42, width: 0.48, height: 0.37, weight: 0.6 },
  { x: 0.24, y: 0.43, width: 0.42, height: 0.38, weight: 0.57 },
  { x: 0.12, y: -0.43, width: 0.42, height: 0.35, weight: 0.5 },
]

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}

function hash(x: number, y: number): number {
  let value = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 0xffffffff
}

function noise(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const u = (x - ix) ** 2 * (3 - 2 * (x - ix))
  const v = (y - iy) ** 2 * (3 - 2 * (y - iy))
  const top = hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u
  const bottom = hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u
  return top * (1 - v) + bottom * v
}

export function createSmokeSprite(): Uint8Array {
  const palette = new Uint8Array(PALETTE_SIZE * 3)
  for (let index = 0; index < PALETTE_SIZE; index++) {
    const shade = 190 + Math.round((index / 255) * 56)
    palette.set([shade, shade, shade], index * 3)
  }
  const frames: Uint8Array[] = []

  for (let frame = 0; frame < FRAME_COUNT; frame++) {
    const pixels = new Uint8Array(SIZE * SIZE)
    frames.push(pixels)
    const angle = frame * Math.PI / 4
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const nx = (x + 0.5 - SIZE / 2) / (SIZE / 2)
        const ny = (y + 0.5 - SIZE / 2) / (SIZE / 2)
        const rx = nx * cos - ny * sin
        const ry = nx * sin + ny * cos
        const radius = Math.hypot(nx, ny)
        const broadNoise = noise((x + 19 + frame * 11) / 12, (y + 7 + frame * 17) / 12)
        const fineNoise = noise((x + 41 + frame * 23) / 4.5, (y + 29 + frame * 7) / 4.5)
        const edge = 0.93 + (broadNoise - 0.5) * 0.1 + (fineNoise - 0.5) * 0.045

        let density = 0
        for (const blob of blobs) {
          const dx = (rx - blob.x) / blob.width
          const dy = (ry - blob.y) / blob.height
          density = Math.max(density, blob.weight * Math.exp(-0.95 * (dx * dx + dy * dy)))
        }
        density *= 0.96 + (broadNoise - 0.5) * 0.1 + (fineNoise - 0.5) * 0.06

        const raggedEdge = 1 - smooth(edge - 0.2, edge + 0.02, radius)
        const billows = smooth(0.08, 0.82, density) * (0.68 + broadNoise * 0.22 + fineNoise * 0.1)
        const opaquePockets = smooth(0.72, 0.99, density)
        const coreRadius = radius + (broadNoise - 0.5) * 0.08 + Math.sin(Math.atan2(ry, rx) * 4 + angle) * 0.025
        const denseCore = 0.86 * (1 - smooth(0.2, 0.7, coreRadius))
        const alpha =
          radius < 0.1
            ? 255
            : Math.round(255 * clamp(Math.max(billows, opaquePockets, denseCore) * raggedEdge, 0, 1))
        pixels[y * SIZE + x] = alpha
      }
    }
  }
  return writeSprite({
    width: SIZE,
    height: SIZE,
    frames,
    palette,
    type: spriteTypes.parallelUpright,
    format: 'indexalpha',
    boundingRadius: (Math.SQRT2 * SIZE) / 2,
    origin: { x: -SIZE / 2, y: -SIZE / 2 }
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = path.join(ROOT, 'sprites', 'frag16_smoke.spr')
  fs.mkdirSync(path.dirname(output), { recursive: true })
  fs.writeFileSync(output, createSmokeSprite())
  console.log(`Wrote ${output}`)
}
