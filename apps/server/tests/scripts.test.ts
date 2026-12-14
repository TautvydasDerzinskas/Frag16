import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { pythonCommand } from '../scripts/build-amxx.ts'
import { isEntry } from '../scripts/entry.ts'
import { keep, trim } from '../scripts/trim-game-data.ts'
import { engineDigest } from '../scripts/install-engine.ts'
import {
  BUILD_FOLDER,
  checkArchive,
  fetchPack,
  hasPack,
  MAP_PACK,
  missingMaps,
  PACK_STAMP,
  type PackRelease
} from '../scripts/fetch-maps.ts'
import { tar } from '../src/main/runtime.ts'
import { STAMP } from '../src/web/seed.ts'

test('build scripts know when Node started them, on every Node 24', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-entry-'))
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

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-trim-'))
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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-digest-'))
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

test('a build fetches the map pack it pins, whole and checked, and only once', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-pack-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  // A release with two maps, packed as the pack's workflow packs it.
  const source = path.join(dir, 'source')
  for (const file of ['cstrike/maps/de_mirage.bsp', 'cstrike/maps/zm_dust2.bsp', 'graphs/de_mirage.graph']) {
    fs.mkdirSync(path.dirname(path.join(source, file)), { recursive: true })
    fs.writeFileSync(path.join(source, file), file)
  }
  const file = path.join(dir, 'pack.tar.gz')
  execFileSync(tar, ['-czf', file, '-C', source, 'cstrike', 'graphs'])
  const archive = fs.readFileSync(file)
  const release: PackRelease = {
    version: '9.9.9',
    url: 'http://127.0.0.1:1/never-fetched',
    size: archive.length,
    sha256: createHash('sha256').update(archive).digest('hex')
  }
  const maps = ['de_mirage', 'zm_dust2']

  assert.throws(() => checkArchive(archive.subarray(1), release), /bytes, not the/)
  const changed = Buffer.from(archive)
  changed.writeUInt8(changed.readUInt8(changed.length - 1) ^ 1, changed.length - 1)
  assert.throws(() => checkArchive(changed, release), /SHA-256/)

  const folder = path.join(dir, 'build', 'map-pack')
  await assert.rejects(fetchPack(folder, release, changed, maps), /SHA-256/)
  assert.ok(!fs.existsSync(folder), 'a failed fetch leaves nothing')
  await assert.rejects(fetchPack(folder, release, archive, [...maps, 'de_alps']), /lacks de_alps/)
  assert.ok(!fs.existsSync(folder))
  assert.deepEqual(fs.readdirSync(path.dirname(folder)), [], 'nor its work folder')

  await fetchPack(folder, release, archive, maps)
  assert.equal(fs.readFileSync(path.join(folder, 'cstrike/maps/zm_dust2.bsp'), 'utf8'), 'cstrike/maps/zm_dust2.bsp')
  assert.ok(fs.existsSync(path.join(folder, 'graphs/de_mirage.graph')))
  assert.equal(fs.readFileSync(path.join(folder, PACK_STAMP), 'utf8').trim(), release.sha256)
  assert.ok(hasPack(folder, release, maps))
  assert.deepEqual(missingMaps(folder, [...maps, 'de_alps']), ['de_alps'])
  // Fetched already: nothing is fetched (the URL would fail) and nothing changes.
  await fetchPack(folder, release, undefined, maps)
  // A pack a newer pin replaces, or one with a map gone, isn't the pinned pack.
  assert.ok(!hasPack(folder, { ...release, sha256: '0'.repeat(64) }, maps))
  fs.rmSync(path.join(folder, 'cstrike/maps/de_mirage.bsp'))
  assert.ok(!hasPack(folder, release, maps))
  await fetchPack(folder, release, archive, maps)
  assert.ok(hasPack(folder, release, maps))
})

test('the pinned map pack has every map the map lists name', () => {
  assert.match(MAP_PACK.url, new RegExp(`/v${MAP_PACK.version}/frag16-maps-${MAP_PACK.version}\\.tar\\.gz$`))
  assert.match(MAP_PACK.sha256, /^[0-9a-f]{64}$/)
  // After npm run maps: the pack in build/ is the pinned one, with every map.
  if (fs.existsSync(BUILD_FOLDER)) assert.ok(hasPack(BUILD_FOLDER), 'build/map-pack is the pinned pack')
})
