import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkArchive, checkDigest, type PackRelease } from '../src/main/pack-archive.ts'

// SHA-256 of the three bytes "abc" (FIPS 180-2 test vector), so the tests don't rely on the code's own hashing.
const ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'

const release: PackRelease = {
  version: '0.0.0-test',
  url: 'http://127.0.0.1:1/never-fetched',
  size: 3,
  sha256: ABC_SHA256
}

const bytes = (text: string) => new TextEncoder().encode(text)

test('checkDigest accepts a matching size and SHA-256', () => {
  assert.doesNotThrow(() => checkDigest(3, ABC_SHA256, release))
})

test('checkDigest names both sizes when the size is wrong', () => {
  assert.throws(
    () => checkDigest(4, ABC_SHA256, release),
    (error: Error) => /\b4 bytes/.test(error.message) && /\b3 expected/.test(error.message)
  )
})

test('checkDigest rejects a different or differently cased SHA-256', () => {
  assert.throws(() => checkDigest(3, 'f'.repeat(64), release), /SHA-256/)
  assert.throws(() => checkDigest(3, ABC_SHA256.toUpperCase(), release), /SHA-256/)
})

test('checkArchive hashes the bytes it is given', () => {
  assert.doesNotThrow(() => checkArchive(bytes('abc'), release))
  assert.throws(() => checkArchive(bytes('abd'), release), /SHA-256/)
  assert.throws(() => checkArchive(bytes('ab'), release), /bytes, not the/)
})
