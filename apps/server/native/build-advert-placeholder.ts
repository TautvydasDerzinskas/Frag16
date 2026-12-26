// Builds the frag16.com placeholder advertisement: one horizontal frame ("Billboard strip") with the Reticle 16 mark,
// FRAG16.COM across the top and a tile for every game mode in the plugin catalogue plus Classic.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { catalog } from '../src/games/cs16/amxx.ts'
import { quantize } from '../src/shared/quantize.ts'
import { spriteTypes, writeSprite } from '../src/shared/sprite.ts'
import {
  createCanvas,
  drawIcon,
  drawMark,
  drawText,
  fillRect,
  textWidth,
  type Color,
  type IconName
} from './pixel-font.ts'

const ROOT = path.dirname(fileURLToPath(import.meta.url))

/** The placeholder's size. 256x128 is what every engine takes; 512x256 is the same picture at twice the pixels. */
export type PlaceholderSize = 256 | 512

export type PlaceholderMode = { id: string; label: string; icon: IconName; color: Color }

const palette = {
  deep: [44, 50, 38],
  accent: [196, 181, 80],
  panel: [76, 88, 68],
  floor: [32, 37, 28],
  ink: [30, 33, 25],
  text: [226, 232, 219],
  muted: [163, 173, 153]
} as const satisfies Record<string, Color>

/** How the known modes look. Short labels fit the tiles. */
const known: Record<string, Omit<PlaceholderMode, 'id'>> = {
  classic: { label: 'CLASSIC', icon: 'crosshair', color: [143, 182, 224] },
  frag16_csdm: { label: 'CSDM', icon: 'respawn', color: [224, 163, 95] },
  frag16_gungame: { label: 'GUNGAME', icon: 'ladder', color: [196, 181, 80] },
  zombie_plague: { label: 'ZOMBIE PLAGUE', icon: 'skull', color: [142, 219, 90] },
  war3ft: { label: 'WAR3FT', icon: 'crown', color: [183, 156, 240] }
}
const fallbackColors: Color[] = [
  [240, 140, 160],
  [120, 210, 210],
  [230, 200, 120]
]

/** Classic first, then every tier-1 (game mode) plugin of the catalogue, in catalogue order. */
export function placeholderModes(plugins: readonly { id: string; name: string; tier?: number }[] = catalog): PlaceholderMode[] {
  const ids = ['classic', ...plugins.filter(plugin => plugin.tier === 1).map(plugin => plugin.id)]
  return ids.map((id, index) => {
    const style = known[id]
    if (style) return { id, ...style }
    const name = plugins.find(plugin => plugin.id === id)?.name ?? id
    return { id, label: name.toUpperCase(), icon: 'star', color: fallbackColors[index % fallbackColors.length]! }
  })
}

/** The label split on its first space, so "ZOMBIE PLAGUE" takes two lines. */
const lines = (label: string): string[] => {
  const space = label.indexOf(' ')
  return space < 0 ? [label] : [label.slice(0, space), label.slice(space + 1)]
}

export function drawPlaceholder(modes: readonly PlaceholderMode[], size: PlaceholderSize = 256) {
  const s = size / 256
  const width = 256 * s
  const height = 128 * s
  const canvas = createCanvas(width, height, palette.deep)
  fillRect(canvas, 0, 0, width, 40 * s, palette.accent)
  drawMark(canvas, 24 * s, 20 * s, 11, s, palette.ink)
  drawText(canvas, 'FRAG16.COM', 44 * s, 10 * s, 3 * s, palette.ink)

  const tileWidth = width / modes.length
  const longest = Math.max(...modes.flatMap(mode => lines(mode.label).map(line => line.length)))
  // Shrink the labels, never below one pixel, until the longest word fits its tile.
  let labelScale = s
  while (labelScale > 1 && longest * 6 * labelScale - labelScale > tileWidth - 2 * s) labelScale--
  modes.forEach((mode, index) => {
    const left = index * tileWidth
    fillRect(canvas, left + s, 44 * s, tileWidth - 2 * s, 66 * s, palette.panel)
    fillRect(canvas, left + s, 44 * s, tileWidth - 2 * s, 3 * s, mode.color)
    drawIcon(canvas, mode.icon, left + tileWidth / 2 - 10.5 * s, 52 * s, 3 * s, mode.color)
    lines(mode.label).forEach((line, row) => {
      drawText(canvas, line, left + (tileWidth - textWidth(line, labelScale)) / 2, 80 * s + row * 10 * s, labelScale, palette.text)
    })
  })

  fillRect(canvas, 0, 114 * s, width, 14 * s, palette.floor)
  const tagline = s > 1 ? 'FREE CS 1.6 SERVERS · PLAY IN YOUR BROWSER' : 'FREE CS 1.6 SERVERS'
  const tagScale = s > 1 ? s / 2 : s
  drawText(canvas, tagline, (width - textWidth(tagline, tagScale)) / 2, height - 10 * s, tagScale, palette.muted)
  return canvas
}

export function createAdvertPlaceholder(
  modes: readonly PlaceholderMode[] = placeholderModes(),
  size: PlaceholderSize = 256
): Uint8Array {
  const picture = drawPlaceholder(modes, size)
  const { palette: colors, indices } = quantize(picture)
  return writeSprite({
    width: picture.width,
    height: picture.height,
    frames: [indices],
    palette: colors,
    type: spriteTypes.oriented,
    format: 'normal'
  })
}

export const placeholderFile = path.join(ROOT, 'sprites', 'frag16_advert.spr')

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.dirname(placeholderFile), { recursive: true })
  fs.writeFileSync(placeholderFile, createAdvertPlaceholder())
  console.log(`Wrote ${placeholderFile}`)
}
