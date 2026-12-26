import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { gameFiles, hasGameData, isFile } from '../src/games/cs16/game-folder.ts'

const tempFolder = (t: TestContext): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-game-folder-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

const makeGameFolder = (root: string, files: readonly string[] = gameFiles): void => {
  for (const file of files) {
    const full = path.join(root, file)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, '')
  }
}

test('isFile is true for a file, false for a folder and false for a missing path', t => {
  const dir = tempFolder(t)
  const file = path.join(dir, 'a.txt')
  fs.writeFileSync(file, '')
  assert.equal(isFile(file), true)
  assert.equal(isFile(dir), false)
  assert.equal(isFile(path.join(dir, 'missing')), false)
})

test('hasGameData is true when both game files exist', t => {
  const dir = tempFolder(t)
  makeGameFolder(dir)
  assert.equal(hasGameData(dir), true)
})

test('hasGameData is false when either game file is missing', t => {
  for (const only of gameFiles) {
    const dir = tempFolder(t)
    makeGameFolder(dir, [only])
    assert.equal(hasGameData(dir), false, `only ${only}`)
  }
  assert.equal(hasGameData(tempFolder(t)), false)
})

test('hasGameData is false when a game file is a folder', t => {
  const dir = tempFolder(t)
  makeGameFolder(dir, gameFiles.slice(1))
  fs.mkdirSync(path.join(dir, 'valve', 'gfx.wad'), { recursive: true })
  assert.equal(hasGameData(dir), false)
})

test('hasGameData is false for an empty string, even when the working folder holds game data', t => {
  const dir = tempFolder(t)
  makeGameFolder(dir)
  const original = process.cwd()
  process.chdir(dir)
  try {
    assert.equal(hasGameData(''), false)
  } finally {
    // Windows can't delete the working folder, so leave it before the cleanup hook runs.
    process.chdir(original)
  }
})

test('hasGameData is false for a folder that does not exist', t => {
  const dir = tempFolder(t)
  assert.equal(hasGameData(path.join(dir, 'nope')), false)
})
