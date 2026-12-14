// A choice's climb, as its card draws it: levels against kills, with every choice's climb on one log scale of kills
// and the card's own drawn bright (design/plugin-settings-view.html, option 1). The geometry is pure; chart() builds
// the SVG from it.
import { svgElement } from './dom.ts'

/** The chart's size in its own units, and the margins its labels sit in. It scales to its card's width. */
export const size = { width: 272, height: 74, left: 16, right: 6, top: 6, bottom: 14 }

export type Scale = {
  /** The kills at the chart's left edge: the power of ten at or below the fewest kills to a first level. */
  low: number
  /** The kills at its right edge, with room past the slowest climb's top level. */
  high: number
  /** The top level. */
  levels: number
  /** The powers of ten between, marked on the kills axis. */
  ticks: number[]
}

/** The level a climb starts at: the levels before it take no kills. */
export const startLevel = (climb: readonly number[]): number => {
  const first = climb.findIndex(kills => kills > 0)
  return first < 0 ? climb.length : first
}

/** The scale every climb on a card shares. */
export function scale(climbs: readonly (readonly number[])[]): Scale {
  const fewest = Math.max(1, Math.min(...climbs.map(climb => climb[startLevel(climb)] ?? 1)))
  const low = 10 ** Math.floor(Math.log10(fewest))
  const high = Math.max(...climbs.map(climb => climb.at(-1) ?? low)) * 1.4
  const ticks: number[] = []
  for (let kills = low; kills <= high; kills *= 10) ticks.push(kills)
  return { low, high, levels: Math.max(...climbs.map(climb => climb.length)), ticks }
}

const tenth = (value: number): number => Math.round(value * 10) / 10

export const x = ({ low, high }: Scale, kills: number): number =>
  tenth(size.left + (Math.log10(kills / low) / Math.log10(high / low)) * (size.width - size.left - size.right))

export const y = ({ levels }: Scale, level: number): number =>
  tenth(size.height - size.bottom - (level / levels) * (size.height - size.bottom - size.top))

/**
 * A climb as steps: from its start level, along to the kills each level takes, up to that level, and on to the chart's
 * edge.
 */
export function path(at: Scale, climb: readonly number[]): string {
  const start = startLevel(climb)
  const steps = climb
    .slice(start)
    .map((kills, index) => `H${x(at, kills)}V${y(at, start + index + 1)}`)
    .join('')
  return `M${x(at, at.low)} ${y(at, start)}${steps}H${size.width - size.right}`
}

/** The room the kills axis's name takes at its right end, with a gap before it. */
const nameRoom = 36

/** Whether a tick has its kills written under it: not where they would run into the axis's name. */
export const labelled = (at: Scale, kills: number): boolean => x(at, kills) <= size.width - size.right - nameRoom

const label = (text: string, left: number, top: number, anchor = 'middle'): SVGTextElement =>
  svgElement('text', { x: left, y: top, 'text-anchor': anchor }, text)

/**
 * The chart on the card of choice `own`: every climb, the others dim beneath it. Hidden from screen readers, as the
 * card says what it shows in words.
 */
export function chart(climbs: readonly (readonly number[])[], own: number): SVGSVGElement {
  const at = scale(climbs)
  const { width, height, left, right, top, bottom } = size
  const svg = svgElement('svg', { class: 'climb', viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' })
  for (const kills of at.ticks) {
    svg.append(svgElement('line', { class: 'tick', x1: x(at, kills), x2: x(at, kills), y1: top, y2: height - bottom }))
    if (labelled(at, kills)) svg.append(label(kills.toLocaleString('en'), x(at, kills), height - 3))
  }
  svg.append(
    label('kills', width - right, height - 3, 'end'),
    label(String(at.levels), left - 4, y(at, at.levels) + 3, 'end'),
    label('0', left - 4, y(at, 0) + 3, 'end'),
    svgElement('line', { class: 'axis', x1: left, x2: width - right, y1: y(at, 0), y2: y(at, 0) })
  )
  const order = [...climbs.keys()].filter(index => index !== own).concat(own)
  for (const index of order) {
    const climb = climbs[index] ?? []
    const mark = `c${index + 1}${index === own ? ' own' : ''}`
    const end = { x: x(at, climb.at(-1) ?? at.low), y: y(at, climb.length) }
    svg.append(
      svgElement('path', { class: 'line ' + mark, d: path(at, climb) }),
      svgElement('rect', { class: 'end ' + mark, x: end.x - 2.5, y: end.y - 2.5, width: 5, height: 5 })
    )
  }
  return svg
}
