import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import {
  createAdvertPlaceholder,
  drawPlaceholder,
  placeholderFile,
  placeholderModes
} from '../native/build-advert-placeholder.ts'
import { glyphs, icons } from '../native/pixel-font.ts'
import { catalog } from '../src/games/cs16/amxx.ts'
import { AdvertImageError, checkImage, fitImage, fitSize, imageToSprite } from '../src/shared/advert-image.ts'
import { quantize, type Rgba } from '../src/shared/quantize.ts'
import { readSprite, spriteTypes, writeSprite } from '../src/shared/sprite.ts'

function picture(
  width: number,
  height: number,
  pixel: (x: number, y: number) => [number, number, number, number]
): Rgba {
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(pixel(x, y), (y * width + x) * 4)
  return { width, height, data }
}

const gradient = (width: number, height: number) =>
  picture(width, height, (x, y) => [(x * 7) % 256, (y * 13) % 256, (x * y) % 256, 255])

test('a picture is never reduced to more than 256 colours', () => {
  const { palette, indices, colors } = quantize(gradient(64, 64))
  assert.ok(colors <= 256)
  assert.equal(palette.length, 768)
  assert.ok(new Set(indices).size <= 256)
})

test('a picture with 255 colours or fewer keeps every colour exactly', () => {
  const image = picture(20, 10, (x, y) => [(x * 12) % 256, (y * 25) % 256, 40, 255])
  const { palette, indices, transparent } = quantize(image)
  assert.equal(transparent, false)
  for (let pixel = 0; pixel < 200; pixel++) {
    const index = indices[pixel]!
    assert.deepEqual(
      [...palette.subarray(index * 3, index * 3 + 3)],
      [...image.data.subarray(pixel * 4, pixel * 4 + 3)]
    )
  }
})

test('transparent pixels become index 255, which is kept free of other colours', () => {
  const image = picture(32, 32, (x, y) => (x < 8 ? [0, 0, 0, 0] : [x * 8, y * 8, 99, 255]))
  const { indices, transparent, colors, palette } = quantize(image)
  assert.equal(transparent, true)
  assert.ok(colors <= 255)
  indices.forEach((index, pixel) => assert.equal(index === 255, image.data[pixel * 4 + 3]! < 128))
  assert.deepEqual([...palette.subarray(765, 768)], [0, 0, 255])
})

test('the same picture always gives the same sprite, with or without dithering', () => {
  const image = gradient(48, 32)
  assert.deepEqual(imageToSprite(image).bytes, imageToSprite(image).bytes)
  assert.deepEqual(imageToSprite(image, { dither: true }).bytes, imageToSprite(image, { dither: true }).bytes)
  assert.notDeepEqual(imageToSprite(image, { dither: true }).bytes, imageToSprite(image).bytes)
})

test('a sprite reads back with the header fields and pixels it was written with', () => {
  const palette = new Uint8Array(768).map((_, index) => index % 251)
  const frames = [new Uint8Array(6 * 3).map((_, index) => index), new Uint8Array(18).fill(7)]
  const bytes = writeSprite({ width: 6, height: 3, frames, palette, type: spriteTypes.oriented, format: 'alphatest' })
  const sprite = readSprite(bytes)
  assert.equal(sprite.type, 3)
  assert.equal(sprite.format, 3)
  assert.equal(sprite.width, 6)
  assert.equal(sprite.height, 3)
  assert.deepEqual(sprite.palette, palette)
  assert.deepEqual(sprite.frames, frames)
  assert.throws(() => readSprite(bytes.subarray(0, bytes.length - 1)), RangeError)
  assert.throws(() => writeSprite({ width: 0, height: 3, frames, palette }), RangeError)
  assert.throws(() => writeSprite({ width: 6, height: 3, frames: [new Uint8Array(5)], palette }), RangeError)
})

test('a picture with transparent pixels becomes an alpha-test sprite and a solid one a normal sprite', () => {
  const solid = imageToSprite(gradient(16, 8))
  assert.equal(solid.transparent, false)
  assert.equal(readSprite(solid.bytes).format, 0)
  assert.equal(readSprite(solid.bytes).type, spriteTypes.oriented)
  const clear = imageToSprite(picture(16, 8, x => [200, 10, 10, x < 4 ? 0 : 255]))
  assert.equal(clear.transparent, true)
  assert.equal(readSprite(clear.bytes).format, 3)
})

test('pictures are fitted inside 256x128 without stretching or enlarging', () => {
  assert.deepEqual(fitSize(1024, 1024), { width: 128, height: 128 })
  assert.deepEqual(fitSize(1000, 500), { width: 256, height: 128 })
  assert.deepEqual(fitSize(64, 16), { width: 64, height: 16 })
  assert.deepEqual(fitSize(1, 5000), { width: 1, height: 128 })
  const big = fitImage(gradient(512, 512))
  assert.equal(big.width, 128)
  assert.equal(big.data.length, 128 * 128 * 4)
  const flat = fitImage(picture(300, 300, () => [10, 20, 30, 255]))
  assert.deepEqual([...flat.data.subarray(0, 4)], [10, 20, 30, 255])
})

test('input checks reject a wrong byte count, zero or too large sizes and non-integers', () => {
  const data = new Uint8Array(16)
  assert.deepEqual(checkImage({ width: 2, height: 2, data }).width, 2)
  for (const bad of [
    { width: 2, height: 2, data: new Uint8Array(15) },
    { width: 0, height: 2, data: new Uint8Array(0) },
    { width: 2, height: -1, data },
    { width: 2.5, height: 2, data },
    { width: Number.NaN, height: 2, data },
    { width: 9000, height: 1, data: new Uint8Array(36000) },
    { width: 2, height: 2, data: [...data] },
    { width: '2', height: 2, data },
    null
  ]) {
    assert.throws(() => checkImage(bad), AdvertImageError)
  }
  assert.throws(() => imageToSprite({ width: 2, height: 2, data: new Uint8Array(3) }), AdvertImageError)
})

test('the placeholder is a valid single-frame sprite wider than it is tall', () => {
  const sprite = readSprite(createAdvertPlaceholder())
  assert.equal(sprite.frames.length, 1)
  assert.equal(sprite.width, 256)
  assert.equal(sprite.height, 128)
  assert.equal(sprite.type, spriteTypes.oriented)
  assert.equal(sprite.format, 0)
  assert.equal(readSprite(createAdvertPlaceholder(undefined, 512)).width, 512)
})

test('the bundled placeholder is up to date with the catalogue', () => {
  assert.deepEqual(new Uint8Array(fs.readFileSync(placeholderFile)), createAdvertPlaceholder())
})

test('the placeholder lists Classic and every game mode of the catalogue', () => {
  const modes = placeholderModes()
  const gameModes = catalog.filter(plugin => plugin.tier === 1)
  assert.ok(gameModes.length >= 4)
  assert.deepEqual(
    modes.map(mode => mode.id),
    ['classic', ...gameModes.map(plugin => plugin.id)]
  )
  assert.ok(
    modes.every(mode => !mode.label.startsWith('FRAG16_')),
    'known modes have short labels'
  )
})

test('a mode added to the catalogue adds a badge to the placeholder', () => {
  const extra = [...catalog, { id: 'newmode', name: 'New Mode', tier: 1, description: '' }]
  const before = placeholderModes(catalog)
  const after = placeholderModes(extra)
  assert.equal(after.length, before.length + 1)
  assert.equal(after.at(-1)?.label, 'NEW MODE')
  assert.notDeepEqual(drawPlaceholder(after).data, drawPlaceholder(before).data)
  assert.equal(readSprite(createAdvertPlaceholder(after)).width, 256)
})

test('each mode draws its own tile', () => {
  const canvas = drawPlaceholder(placeholderModes())
  const modes = placeholderModes()
  const tile = canvas.width / modes.length
  modes.forEach((mode, index) => {
    const at = (Math.floor(index * tile + tile / 2) + 44 * canvas.width) * 4
    assert.deepEqual([...canvas.data.subarray(at, at + 3)], [...mode.color])
  })
})

test('the pixel font has every character the placeholder uses and well-formed glyphs and icons', () => {
  const text = new Set(
    [...placeholderModes().map(mode => mode.label), 'FRAG16.COM', 'FREE CS 1.6 SERVERS · PLAY IN YOUR BROWSER'].join('')
  )
  for (const character of text) assert.ok(glyphs[character], `missing glyph ${JSON.stringify(character)}`)
  for (const rows of Object.values(glyphs)) {
    assert.equal(rows.length, 7)
    assert.ok(rows.every(row => row >= 0 && row < 32))
  }
  for (const rows of Object.values(icons)) {
    assert.equal(rows.length, 7)
    assert.ok(rows.every(row => row.length === 7))
  }
  for (const mode of placeholderModes()) assert.ok(mode.icon in icons)
})
