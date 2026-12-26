// The advertisement picture setting's pure parts: its value, how sprites and pixels travel as text, and the summary.
import { TRANSPARENT_INDEX } from './quantize.ts'
import { readSprite, spriteFormats } from './sprite.ts'
import type { PluginOptions } from '../games/cs16/settings.ts'
import type { AdvertPictureInfo } from './types.ts'

/** The plugin's id and its picture setting, as PluginOptions keys them. */
export const ADVERT_PLUGIN = 'frag16_advert'
export const ADVERT_PICTURE_SETTING = 'picture'

/** A stored picture's name: the SHA-256 of its sprite file. */
export const PICTURE_HASH = /^[0-9a-f]{64}$/

/** The setting's value when it is one: a hash, else '' for the built-in picture. */
export const pictureValue = (value: unknown): string =>
  typeof value === 'string' && PICTURE_HASH.test(value) ? value : ''

/** The host's picture in these options, or '' for the built-in one. */
export const pictureOf = (options: PluginOptions): string =>
  pictureValue(options[ADVERT_PLUGIN]?.[ADVERT_PICTURE_SETTING])

const CHUNK = 0x8000

export function toBase64(bytes: Uint8Array): string {
  let text = ''
  for (let at = 0; at < bytes.length; at += CHUNK) text += String.fromCharCode(...bytes.subarray(at, at + CHUNK))
  return btoa(text)
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let at = 0; at < binary.length; at++) bytes[at] = binary.charCodeAt(at)
  return bytes
}

/** What a sprite file shows: its first frame as RGBA, where an alpha-test sprite's see-through index is clear. */
export function describeSprite(bytes: Uint8Array, hash = ''): AdvertPictureInfo {
  const sprite = readSprite(bytes)
  const frame = sprite.frames[0]!
  const transparent = sprite.format === spriteFormats.alphatest
  const pixels = new Uint8Array(sprite.width * sprite.height * 4)
  const used = new Set<number>()
  frame.forEach((index, at) => {
    const clear = transparent && index === TRANSPARENT_INDEX
    if (!clear) used.add(index)
    pixels.set(
      clear
        ? [0, 0, 0, 0]
        : [sprite.palette[index * 3]!, sprite.palette[index * 3 + 1]!, sprite.palette[index * 3 + 2]!, 255],
      at * 4
    )
  })
  return {
    hash,
    width: sprite.width,
    height: sprite.height,
    transparent,
    colors: used.size,
    bytes: bytes.length,
    pixels: toBase64(pixels)
  }
}

/** The advertisement plugin's settings in a few words, for its row and its cog: "Custom picture, 12 maps with spots". */
export function pictureSummary(hash: string, maps: number | undefined): string {
  const picture = hash ? 'Custom picture' : 'frag16.com placeholder'
  if (maps === undefined) return picture
  return `${picture}, ${maps} ${maps === 1 ? 'map' : 'maps'} with spots`
}
