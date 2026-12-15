import { randomBytes, randomInt } from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'
import type { Challenge } from '../shared/admin.ts'

// Coordinates in a 24 x 24 tile. Only the server knows which symbol is in each position.
// Vary the strokes on every draw so the images aren't stable identifiers.
const symbols: Record<string, number[][]> = {
  star: [[12, 2, 15, 8, 22, 9, 17, 14, 18, 21, 12, 18, 6, 21, 7, 14, 2, 9, 9, 8, 12, 2]],
  flag: [[5, 22, 5, 4, 9, 2, 16, 5, 21, 3, 21, 14, 16, 16, 9, 13, 5, 15]],
  shield: [[12, 2, 20, 5, 20, 11, 19, 15, 16, 19, 12, 22, 8, 19, 5, 15, 4, 11, 4, 5, 12, 2]],
  crown: [
    [5, 17, 2, 6, 8, 10, 12, 3, 16, 10, 22, 6, 19, 17, 5, 17],
    [6, 21, 18, 21]
  ],
  headphones: [
    [3, 15, 3, 10, 4, 7, 7, 4, 10, 3, 14, 3, 17, 4, 20, 7, 21, 10, 21, 15],
    [3, 12, 8, 12, 8, 21, 3, 21, 3, 12],
    [21, 12, 16, 12, 16, 21, 21, 21, 21, 12]
  ],
  bolt: [[14, 2, 4, 14, 11, 14, 10, 22, 20, 10, 13, 10, 14, 2]],
  bell: [
    [10, 21, 14, 21],
    [12, 2, 12, 4],
    [3, 17, 5, 14, 5, 10, 6, 7, 9, 4, 15, 4, 18, 7, 19, 10, 19, 14, 21, 17, 3, 17]
  ],
  cloud: [
    [6, 19, 3, 18, 2, 15, 2, 13, 3, 11, 6, 10, 7, 7, 10, 5, 14, 5, 17, 7, 18, 10, 21, 11, 22, 14, 21, 17, 18, 19, 6, 19]
  ]
}

function draw(lines: number[][]): string {
  const paths = lines.map(line => {
    const points = line.map(value => value + randomInt(-4, 5) / 10)
    return `<polyline points="${points.join(' ')}"/>`
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#f0f3e8" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><g transform="rotate(${randomInt(-9, 10)} 12 12)">${paths.join('')}</g></svg>`
  const renderer = new Resvg(svg, { fitTo: { mode: 'width', value: 56 }, font: { loadSystemFonts: false } })
  return 'data:image/png;base64,' + renderer.render().asPng().toString('base64')
}

export function makeChallenge(): { challenge: Challenge; answer: number[] } {
  const names = Object.keys(symbols)
  const tiles = Array.from({ length: names.length }, () => names.splice(randomInt(names.length), 1)[0]!)
  const first = randomInt(tiles.length)
  const second = (first + randomInt(1, tiles.length)) % tiles.length
  return {
    challenge: {
      id: randomBytes(24).toString('hex'),
      prompt: [tiles[first]!, tiles[second]!],
      images: tiles.map(name => draw(symbols[name]!))
    },
    answer: [first, second]
  }
}
