import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createSmokeSprite } from '../native/build-smoke-sprite.ts'

const SPRITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../native/sprites/frag16_smoke.spr')

test('the bundled smoke sprite is reproducible and has an opaque centre with a soft edge', () => {
  const bytes = createSmokeSprite()
  assert.deepEqual(new Uint8Array(fs.readFileSync(SPRITE)), bytes)

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  assert.equal(String.fromCharCode(...bytes.subarray(0, 4)), 'IDSP')
  assert.equal(view.getInt32(4, true), 2)
  assert.equal(view.getInt32(12, true), 2)
  assert.equal(view.getInt32(20, true), 64)
  assert.equal(view.getInt32(24, true), 64)
  assert.equal(view.getInt32(28, true), 4)

  const frameSize = 20 + 64 * 64
  const firstPixels = 42 + 256 * 3 + 20
  const frames: number[][] = []
  for (let frame = 0; frame < 4; frame++) {
    const pixels = bytes.subarray(firstPixels + frame * frameSize, firstPixels + frame * frameSize + 64 * 64)
    frames.push([...pixels])
    assert.equal(pixels[32 * 64 + 32], 255)
    assert.ok(pixels.some(alpha => alpha > 0 && alpha < 220))
    assert.ok(pixels.some(alpha => alpha === 0))
    for (let y = 30; y < 35; y++) {
      for (let x = 30; x < 35; x++) assert.ok(pixels[y * 64 + x]! >= 220)
    }
  }
  assert.equal(new Set(frames.map(frame => frame.join(','))).size, 4)
})
