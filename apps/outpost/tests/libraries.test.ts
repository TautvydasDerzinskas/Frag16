import assert from 'node:assert/strict'
import test from 'node:test'
import { libraryNames } from '../src/main/libraries.ts'

// The AMX Mod X core finds a module by name with this suffix, and Metamod reads a plugins.ini line only when it
// starts with its own OS's word, so each must match what native/build.py builds and what loads it.
test('the bundle names its libraries as the code that loads them looks them up on each OS', () => {
  assert.deepEqual(libraryNames('darwin'), { extension: '.dylib', moduleSuffix: '_amxx.dylib', metamod: 'mac' })
  assert.deepEqual(libraryNames('linux'), { extension: '.so', moduleSuffix: '_amxx_amd64.so', metamod: 'linux' })
  assert.deepEqual(libraryNames('win32'), { extension: '.dll', moduleSuffix: '_amxx.dll', metamod: 'win32' })
  assert.equal(libraryNames('freebsd'), undefined)
})
