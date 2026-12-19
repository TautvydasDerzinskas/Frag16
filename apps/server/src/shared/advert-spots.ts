// Where the advertisement plugin hangs its pictures. The file native/adverts/spots.ini has a section per map and a
// line per spot; the plugin's own per-map file (written by prepare()) and the editor's saved spots use the same lines.
//
//   [de_dust2]
//   -1024 512 128.5  0 90 0  256 128
//
// A line is `x y z  pitch yaw roll  width height`: the centre of the frame on the wall, the angles it faces out
// along, and its size in game units.

export type Spot = {
  x: number
  y: number
  z: number
  pitch: number
  yaw: number
  roll: number
  width: number
  height: number
}

export type SpotsByMap = Map<string, Spot[]>

export const spotFields = ['x', 'y', 'z', 'pitch', 'yaw', 'roll', 'width', 'height'] as const satisfies (keyof Spot)[]

/** Farthest from the origin a spot can be, and the largest and smallest frame a spot can have, in game units. */
export const MAX_COORDINATE = 32768
export const MAX_SIZE = 4096
export const MIN_SIZE = 1

const MAP_NAME = /^[A-Za-z0-9_-]{1,63}$/
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/

export class SpotsError extends Error {}

/** Whether a map name is safe to use as a section name and to compare with the engine's map name. */
export const isMapName = (name: string): boolean => MAP_NAME.test(name)

/** A spot's problem in words, or null when it can be placed. */
export function spotProblem(spot: Spot): string | null {
  for (const field of spotFields) {
    if (!Number.isFinite(spot[field])) return `${field} is not a number`
  }
  for (const field of ['x', 'y', 'z'] as const) {
    if (Math.abs(spot[field]) > MAX_COORDINATE) return `${field} is outside the map`
  }
  for (const field of ['pitch', 'yaw', 'roll'] as const) {
    if (Math.abs(spot[field]) > 360) return `${field} is not an angle`
  }
  for (const field of ['width', 'height'] as const) {
    if (spot[field] < MIN_SIZE || spot[field] > MAX_SIZE) return `${field} must be from ${MIN_SIZE} to ${MAX_SIZE}`
  }
  return null
}

/** One spot line's spot, or an error naming the problem. Throws {@link SpotsError}. */
export function parseSpot(line: string): Spot {
  const words = line.trim().split(/\s+/)
  if (words.length !== spotFields.length) {
    throw new SpotsError(`a spot has ${spotFields.length} numbers (${spotFields.join(' ')}), not ${words.length}`)
  }
  if (words.some(word => !NUMBER.test(word))) throw new SpotsError('a spot holds only plain numbers')
  const [x, y, z, pitch, yaw, roll, width, height] = words.map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number
  ]
  const spot = { x, y, z, pitch, yaw, roll, width, height }
  const problem = spotProblem(spot)
  if (problem) throw new SpotsError(problem)
  return spot
}

/** Reads the whole file. A section that appears twice is joined. Comments start with `;` or `#`. */
export function parseSpots(text: string): SpotsByMap {
  const maps: SpotsByMap = new Map()
  let current: Spot[] | null = null
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.replace(/[;#].*$/, '').trim()
    if (!line) return
    try {
      const section = /^\[(.*)\]$/.exec(line)
      if (section) {
        const name = (section[1] ?? '').trim().toLowerCase()
        if (!isMapName(name)) throw new SpotsError(`"${section[1]}" is not a map name`)
        current = maps.get(name) ?? []
        maps.set(name, current)
      } else if (current) {
        current.push(parseSpot(line))
      } else {
        throw new SpotsError('a spot comes before any [map] section')
      }
    } catch (error) {
      if (error instanceof SpotsError) throw new SpotsError(`Line ${index + 1}: ${error.message}`)
      throw error
    }
  })
  return maps
}

/** A number as short as it can be while reading back to the same value at two decimals. */
const format = (value: number): string => String(Math.round(value * 100) / 100 + 0)

export const spotLine = (spot: Spot): string => spotFields.map(field => format(spot[field])).join(' ')

/** Spots in a fixed order: by position, so a file written twice from the same spots is the same file. */
export function sortSpots(spots: readonly Spot[]): Spot[] {
  return [...spots].sort(
    (a, b) => a.x - b.x || a.y - b.y || a.z - b.z || a.yaw - b.yaw || a.width - b.width || a.height - b.height
  )
}

/**
 * The file for these spots: maps in name order, spots in position order. A map without spots is left out, or with
 * `keepEmpty` written as an empty section, which says its spots were deleted.
 */
export function writeSpots(maps: ReadonlyMap<string, readonly Spot[]>, header = '', keepEmpty = false): string {
  const sections = [...maps]
    .filter(([, spots]) => keepEmpty || spots.length)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([map, spots]) => {
      if (!isMapName(map)) throw new SpotsError(`"${map}" is not a map name`)
      for (const spot of spots) {
        const problem = spotProblem(spot)
        if (problem) throw new SpotsError(`${map}: ${problem}`)
      }
      return [`[${map}]`, ...sortSpots(spots).map(spotLine), ''].join('\n')
    })
  const comment = header
    ? header
        .split('\n')
        .map(line => `; ${line}`.trimEnd())
        .join('\n') + '\n\n'
    : ''
  return comment + sections.join('\n')
}

/** The spots of the maps named, as sections in a file. Maps with no spots are left out. */
export function spotsFor(maps: ReadonlyMap<string, readonly Spot[]>, names: readonly string[]): SpotsByMap {
  const wanted = new Set(names.map(name => name.toLowerCase()))
  return new Map([...maps].filter(([name]) => wanted.has(name)).map(([name, spots]) => [name, [...spots]]))
}
