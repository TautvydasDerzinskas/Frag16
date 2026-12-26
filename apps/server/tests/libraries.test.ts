import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { builtFor } from '../src/games/cs16/amxx.ts'
import { libraryNames } from '../src/games/cs16/libraries.ts'

// The AMX Mod X core finds a module by name with this suffix, and Metamod reads a plugins.ini line only when it
// starts with its own OS's word, so each must match what native/build.py builds and what loads it.
test('the bundle names its libraries as the code that loads them looks them up on each OS', () => {
  assert.deepEqual(libraryNames('darwin'), { extension: '.dylib', moduleSuffix: '_amxx.dylib', metamod: 'mac' })
  assert.deepEqual(libraryNames('linux'), { extension: '.so', moduleSuffix: '_amxx_amd64.so', metamod: 'linux' })
  assert.deepEqual(libraryNames('win32'), { extension: '.dll', moduleSuffix: '_amxx.dll', metamod: 'win32' })
  assert.equal(libraryNames('freebsd'), undefined)
})

// Frag16 Server runs AMX Mod X on every launch where it is built, so a package without the bundle can't start a server.
test('the desktop package ships the AMX Mod X bundle on every system it is built for', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    build: Record<string, { extraResources?: { from: string; to: string }[] }>
  }
  const section: Record<string, string> = { darwin: 'mac', linux: 'linux', win32: 'win' }
  for (const system of builtFor) {
    const name = section[system.split('-')[0] ?? '']
    assert.ok(name, `electron-builder has a section for ${system}`)
    assert.deepEqual(pkg.build[name]?.extraResources, [{ from: 'build/amxx-' + system, to: 'amxx-' + system }], system)
  }
})
