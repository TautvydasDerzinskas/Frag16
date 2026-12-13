import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { pythonCommand } from '../scripts/build-amxx.ts'
import { isEntry } from '../scripts/entry.ts'
import { keep, trim } from '../scripts/trim-game-data.ts'
import { engineDigest } from '../scripts/install-engine.ts'
import { STAMP } from '../src/web/seed.ts'

test('build scripts know when Node started them, on every Node 24', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-entry-'))
  try {
    const script = path.join(dir, 'build.ts')
    const other = path.join(dir, 'icons.ts')
    fs.writeFileSync(script, '')
    fs.writeFileSync(other, '')
    // A junction on Windows needs no symbolic link privilege.
    fs.symlinkSync(dir, path.join(dir, 'link'), process.platform === 'win32' ? 'junction' : 'dir')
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

// Windows installs Python 3 as python, without a python3 command, so npm run build:amxx and predist failed there.
test('AMX Mod X builds with the Python 3 command each system has', () => {
  assert.equal(pythonCommand('win32'), 'python')
  assert.equal(pythonCommand('linux'), 'python3')
  assert.equal(pythonCommand('darwin'), 'python3')
})

test('the game data CI caches holds what a server reads, and no sounds, textures or other maps', () => {
  const maps = ['de_dust2']
  for (const file of [
    'valve/liblist.gam',
    'valve/delta.lst',
    'valve/gfx.wad',
    'valve/decals.wad',
    'cstrike/decals.wad',
    'cstrike/liblist.gam',
    'cstrike/events/ak47.sc',
    'cstrike/models/player/gign/gign.mdl',
    'valve/sprites/laserbeam.spr',
    'cstrike/maps/de_dust2.bsp',
    'cstrike\\models\\w_c4.mdl'
  ])
    assert.equal(keep(file, maps), true, file)
  for (const file of [
    'valve/halflife.wad',
    'cstrike/cs_dust.wad',
    'cstrike/sound/radio/go.wav',
    'cstrike/maps/de_nuke.bsp',
    'cstrike/maps/de_dust2.res',
    'cstrike/overviews/de_dust2.bmp',
    'cstrike/dlls/cs.so',
    'valve/media/gamestartup.mp3',
    'other/liblist.gam',
    'valve',
    'readme.txt'
  ])
    assert.equal(keep(file, maps), false, file)

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-trim-'))
  try {
    for (const file of ['valve/gfx.wad', 'valve/halflife.wad', 'cstrike/maps/de_dust2.bsp', 'cstrike/sound/a.wav']) {
      fs.mkdirSync(path.join(dir, 'from', path.dirname(file)), { recursive: true })
      fs.writeFileSync(path.join(dir, 'from', file), file)
    }
    assert.equal(trim(path.join(dir, 'from'), path.join(dir, 'to'), maps), 2)
    assert.equal(
      fs.readFileSync(path.join(dir, 'to', 'cstrike', 'maps', 'de_dust2.bsp'), 'utf8'),
      'cstrike/maps/de_dust2.bsp'
    )
    assert.ok(!fs.existsSync(path.join(dir, 'to', 'cstrike', 'sound')))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test("the image's engine stamp changes with any engine file, and not with the stamp itself", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-digest-'))
  try {
    fs.mkdirSync(path.join(root, 'cstrike', 'dlls'), { recursive: true })
    fs.writeFileSync(path.join(root, 'xash'), 'engine')
    fs.writeFileSync(path.join(root, 'cstrike', 'dlls', 'cs_amd64.so'), 'game')
    const first = engineDigest(root)
    assert.match(first, /^[0-9a-f]{64}$/)
    fs.writeFileSync(path.join(root, STAMP), first)
    assert.equal(engineDigest(root), first, 'the stamp is not part of what it names')
    fs.writeFileSync(path.join(root, 'cstrike', 'dlls', 'cs_amd64.so'), 'game 2')
    const changed = engineDigest(root)
    assert.notEqual(changed, first)
    fs.renameSync(path.join(root, 'xash'), path.join(root, 'xash3d'))
    assert.notEqual(engineDigest(root), changed, 'a renamed file changes it too')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
