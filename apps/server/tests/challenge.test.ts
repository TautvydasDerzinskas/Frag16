import assert from 'node:assert/strict'
import test from 'node:test'
import { makeChallenge } from '../src/web/challenge.ts'

const SYMBOL_COUNT = 8

test('makeChallenge draws one image per symbol', () => {
  const { challenge } = makeChallenge()
  assert.equal(challenge.images.length, SYMBOL_COUNT)
})

test('makeChallenge images are PNG data URLs', () => {
  const { challenge } = makeChallenge()
  for (const image of challenge.images) {
    assert.match(image, /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/)
    const bytes = Buffer.from(image.slice('data:image/png;base64,'.length), 'base64')
    assert.deepEqual([...bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47])
  }
})

test('makeChallenge asks for two different symbols', () => {
  for (let i = 0; i < 20; i++) {
    const { challenge } = makeChallenge()
    assert.equal(challenge.prompt.length, 2)
    assert.notEqual(challenge.prompt[0], challenge.prompt[1])
  }
})

test('makeChallenge answer holds two distinct indexes in range', () => {
  for (let i = 0; i < 50; i++) {
    const { challenge, answer } = makeChallenge()
    assert.equal(answer.length, 2)
    assert.notEqual(answer[0], answer[1])
    for (const index of answer) {
      assert.ok(Number.isInteger(index))
      assert.ok(index >= 0 && index < challenge.images.length)
    }
  }
})

test('makeChallenge ids are 48 hex characters and differ between calls', () => {
  const ids = Array.from({ length: 20 }, () => makeChallenge().challenge.id)
  for (const id of ids) assert.match(id, /^[0-9a-f]{48}$/)
  assert.equal(new Set(ids).size, ids.length)
})
