import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { isEntry } from '../scripts/entry.ts'

test('build scripts know when Node started them, on every Node 24', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-entry-'))
  try {
    const script = path.join(dir, 'build.ts')
    const other = path.join(dir, 'icons.ts')
    fs.writeFileSync(script, '')
    fs.writeFileSync(other, '')
    fs.symlinkSync(dir, path.join(dir, 'link'))
    const url = pathToFileURL(script).href
    assert.equal(isEntry(url, script), true)
    // Started through a link (the repo's ../cs-server-app is one), or by a relative path.
    assert.equal(isEntry(url, path.join(dir, 'link', 'build.ts')), true)
    assert.equal(isEntry(url, path.relative(process.cwd(), script)), true)
    // Imported by another script, by a test runner, or with no script at all.
    assert.equal(isEntry(url, other), false)
    assert.equal(isEntry(url, path.join(dir, 'missing.ts')), false)
    assert.equal(isEntry(url, undefined), false)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
