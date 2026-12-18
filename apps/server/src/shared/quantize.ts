// Median-cut colour reduction for sprite pictures. Pure and deterministic: the same pixels always give the same result.

export type Rgba = { width: number; height: number; data: Uint8Array | Uint8ClampedArray }

export type Quantized = {
  /** 256 RGB triples; unused entries are black. With transparency, entry 255 is the see-through colour. */
  palette: Uint8Array
  /** One palette index per pixel. */
  indices: Uint8Array
  /** True when some pixel was see-through: those pixels use index 255. */
  transparent: boolean
  /** Palette entries in use, not counting the see-through one. */
  colors: number
}

export type QuantizeOptions = {
  /** Floyd-Steinberg error diffusion. */
  dither?: boolean
  /** Pixels with less alpha than this are see-through. */
  alphaThreshold?: number
}

export const TRANSPARENT_INDEX = 255

type Entry = { key: number; r: number; g: number; b: number; count: number }

function nearest(palette: number[], used: number, r: number, g: number, b: number): number {
  let best = 0
  let bestDistance = Infinity
  for (let index = 0; index < used; index++) {
    const dr = palette[index * 3]! - r
    const dg = palette[index * 3 + 1]! - g
    const db = palette[index * 3 + 2]! - b
    const distance = dr * dr + dg * dg + db * db
    if (distance < bestDistance) {
      bestDistance = distance
      best = index
    }
  }
  return best
}

/** Splits `entries` into at most `limit` boxes by repeatedly halving the box with the most pixels at its median. */
function medianCut(entries: Entry[], limit: number): Entry[][] {
  const boxes: Entry[][] = [entries]
  const weight = (box: Entry[]) => box.reduce((sum, entry) => sum + entry.count, 0)
  while (boxes.length < limit) {
    let pick = -1
    let pickWeight = -1
    boxes.forEach((box, index) => {
      const total = weight(box)
      if (box.length > 1 && total > pickWeight) {
        pick = index
        pickWeight = total
      }
    })
    if (pick < 0) break
    const box = boxes[pick]!
    const ranges = [0, 1, 2].map(channel => {
      const values = box.map(entry => [entry.r, entry.g, entry.b][channel]!)
      return Math.max(...values) - Math.min(...values)
    })
    const channel = ranges[0]! >= ranges[1]! && ranges[0]! >= ranges[2]! ? 0 : ranges[1]! >= ranges[2]! ? 1 : 2
    const value = (entry: Entry) => [entry.r, entry.g, entry.b][channel]!
    const sorted = [...box].sort((a, b) => value(a) - value(b) || a.key - b.key)
    let seen = 0
    let cut = 1
    for (let index = 0; index < sorted.length - 1; index++) {
      seen += sorted[index]!.count
      cut = index + 1
      if (seen * 2 >= pickWeight) break
    }
    boxes.splice(pick, 1, sorted.slice(0, cut), sorted.slice(cut))
  }
  return boxes
}

export function quantize(image: Rgba, options: QuantizeOptions = {}): Quantized {
  const { width, height, data } = image
  const threshold = options.alphaThreshold ?? 128
  const total = width * height
  const clear = new Uint8Array(total)
  let transparent = false
  const counts = new Map<number, Entry>()
  for (let pixel = 0; pixel < total; pixel++) {
    if (data[pixel * 4 + 3]! < threshold) {
      clear[pixel] = 1
      transparent = true
      continue
    }
    const r = data[pixel * 4]!
    const g = data[pixel * 4 + 1]!
    const b = data[pixel * 4 + 2]!
    const key = (r << 16) | (g << 8) | b
    const entry = counts.get(key)
    if (entry) entry.count++
    else counts.set(key, { key, r, g, b, count: 1 })
  }

  const limit = transparent ? TRANSPARENT_INDEX : 256
  const entries = [...counts.values()]
  const palette: number[] = []
  if (entries.length <= limit) {
    // Few enough colours: keep every one exactly, in the order they first appear.
    for (const entry of entries) palette.push(entry.r, entry.g, entry.b)
  } else {
    for (const box of medianCut(entries, limit)) {
      const weight = box.reduce((sum, entry) => sum + entry.count, 0)
      const mean = (pick: (entry: Entry) => number) =>
        Math.round(box.reduce((sum, entry) => sum + pick(entry) * entry.count, 0) / weight)
      palette.push(
        mean(entry => entry.r),
        mean(entry => entry.g),
        mean(entry => entry.b)
      )
    }
  }
  const used = palette.length / 3
  const exact = new Map<number, number>()
  const lookup = (r: number, g: number, b: number): number => {
    const key = (r << 16) | (g << 8) | b
    let index = exact.get(key)
    if (index === undefined) {
      index = nearest(palette, used, r, g, b)
      exact.set(key, index)
    }
    return index
  }

  const indices = new Uint8Array(total)
  if (options.dither) {
    const errors = new Float32Array(total * 3)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const pixel = y * width + x
        if (clear[pixel]) {
          indices[pixel] = TRANSPARENT_INDEX
          continue
        }
        const wanted = [0, 1, 2].map(channel =>
          Math.min(255, Math.max(0, Math.round(data[pixel * 4 + channel]! + errors[pixel * 3 + channel]!)))
        ) as [number, number, number]
        const index = nearest(palette, used, wanted[0], wanted[1], wanted[2])
        indices[pixel] = index
        for (let channel = 0; channel < 3; channel++) {
          const error = wanted[channel]! - palette[index * 3 + channel]!
          const spread = (dx: number, dy: number, share: number) => {
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || nx >= width || ny >= height) return
            errors[(ny * width + nx) * 3 + channel]! += error * share
          }
          spread(1, 0, 7 / 16)
          spread(-1, 1, 3 / 16)
          spread(0, 1, 5 / 16)
          spread(1, 1, 1 / 16)
        }
      }
    }
  } else {
    for (let pixel = 0; pixel < total; pixel++) {
      indices[pixel] = clear[pixel]
        ? TRANSPARENT_INDEX
        : lookup(data[pixel * 4]!, data[pixel * 4 + 1]!, data[pixel * 4 + 2]!)
    }
  }

  const out = new Uint8Array(256 * 3)
  out.set(palette)
  // The engine's see-through colour is conventionally blue, so edges blend towards it, not black.
  if (transparent) out.set([0, 0, 255], TRANSPARENT_INDEX * 3)
  return { palette: out, indices, transparent, colors: used }
}
