// GoldSrc sprite (.spr, IDSP version 2) writer and reader. Pure: bytes in, bytes out.

export const PALETTE_SIZE = 256
export const MAX_SPRITE_SIDE = 4096
const HEADER_SIZE = 42
const FRAME_HEADER_SIZE = 20
const PALETTE_OFFSET = HEADER_SIZE

/** How the engine places the sprite (the header's type field). */
export const spriteTypes = {
  parallelUpright: 0,
  facingUpright: 1,
  parallel: 2,
  oriented: 3,
  parallelOriented: 4
} as const
export type SpriteType = (typeof spriteTypes)[keyof typeof spriteTypes]

/** How the engine draws the pixels (the header's texture format field). `alphatest` makes index 255 see-through. */
export const spriteFormats = { normal: 0, additive: 1, indexalpha: 2, alphatest: 3 } as const
export type SpriteFormat = keyof typeof spriteFormats

export type SpriteInput = {
  width: number
  height: number
  /** One array of width * height palette indices per frame. */
  frames: readonly Uint8Array[]
  /** 256 RGB triples. */
  palette: Uint8Array
  type?: SpriteType
  format?: SpriteFormat
  /** Defaults to half the diagonal. */
  boundingRadius?: number
  /** Each frame's top-left corner relative to the sprite's centre. Defaults to (-width / 2, height / 2). */
  origin?: { x: number; y: number }
}

export type Sprite = {
  type: number
  format: number
  boundingRadius: number
  width: number
  height: number
  palette: Uint8Array
  frames: Uint8Array[]
}

function checkSide(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > MAX_SPRITE_SIDE) {
    throw new RangeError(`Sprite ${name} must be a whole number from 1 to ${MAX_SPRITE_SIDE}.`)
  }
}

export function writeSprite(input: SpriteInput): Uint8Array {
  const { width, height, frames, palette } = input
  checkSide('width', width)
  checkSide('height', height)
  if (frames.length < 1) throw new RangeError('A sprite needs at least one frame.')
  if (palette.length !== PALETTE_SIZE * 3) throw new RangeError('A sprite palette has 256 RGB colours.')
  for (const frame of frames) {
    if (frame.length !== width * height) throw new RangeError('A sprite frame needs one index per pixel.')
  }
  const frameSize = FRAME_HEADER_SIZE + width * height
  const firstFrame = PALETTE_OFFSET + PALETTE_SIZE * 3
  const bytes = new Uint8Array(firstFrame + frames.length * frameSize)
  const view = new DataView(bytes.buffer)
  bytes.set(
    [...'IDSP'].map(character => character.charCodeAt(0)),
    0
  )
  view.setInt32(4, 2, true)
  view.setInt32(8, input.type ?? spriteTypes.parallel, true)
  view.setInt32(12, spriteFormats[input.format ?? 'indexalpha'], true)
  view.setFloat32(16, input.boundingRadius ?? Math.hypot(width, height) / 2, true)
  view.setInt32(20, width, true)
  view.setInt32(24, height, true)
  view.setInt32(28, frames.length, true)
  view.setFloat32(32, 0, true)
  view.setInt32(36, 0, true)
  view.setInt16(40, PALETTE_SIZE, true)
  bytes.set(palette, PALETTE_OFFSET)
  frames.forEach((frame, index) => {
    const header = firstFrame + index * frameSize
    view.setInt32(header, 0, true)
    view.setInt32(header + 4, input.origin?.x ?? -Math.floor(width / 2), true)
    view.setInt32(header + 8, input.origin?.y ?? Math.floor(height / 2), true)
    view.setInt32(header + 12, width, true)
    view.setInt32(header + 16, height, true)
    bytes.set(frame, header + FRAME_HEADER_SIZE)
  })
  return bytes
}

export function readSprite(bytes: Uint8Array): Sprite {
  if (bytes.length < HEADER_SIZE + PALETTE_SIZE * 3) throw new RangeError('Not a sprite: too short.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'IDSP') throw new RangeError('Not a sprite: bad magic.')
  if (view.getInt32(4, true) !== 2) throw new RangeError('Only sprite version 2 is supported.')
  const width = view.getInt32(20, true)
  const height = view.getInt32(24, true)
  const count = view.getInt32(28, true)
  checkSide('width', width)
  checkSide('height', height)
  if (count < 1 || view.getInt16(40, true) !== PALETTE_SIZE) throw new RangeError('Unsupported sprite header.')
  const firstFrame = PALETTE_OFFSET + PALETTE_SIZE * 3
  const frameSize = FRAME_HEADER_SIZE + width * height
  if (bytes.length !== firstFrame + count * frameSize) throw new RangeError('Sprite size does not match its header.')
  const frames: Uint8Array[] = []
  for (let index = 0; index < count; index++) {
    const start = firstFrame + index * frameSize + FRAME_HEADER_SIZE
    frames.push(bytes.slice(start, start + width * height))
  }
  return {
    type: view.getInt32(8, true),
    format: view.getInt32(12, true),
    boundingRadius: view.getFloat32(16, true),
    width,
    height,
    palette: bytes.slice(PALETTE_OFFSET, firstFrame),
    frames
  }
}
