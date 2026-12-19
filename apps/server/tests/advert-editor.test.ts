import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import {
  advertConfig,
  advertEditor,
  advertSavedSpots,
  advertSpots,
  advertSprite,
  installAdvert,
  mergeSpots,
  readSavedSpots,
  seedSavedSpots
} from '../src/main/advert.ts'
import { parseSpots, writeSpots, type Spot } from '../src/shared/advert-spots.ts'
import { PALETTE_SIZE, writeSprite } from '../src/shared/sprite.ts'
import { importSpots, leadingComment, run, savedFile } from '../scripts/advert-spots.ts'

const spot = (x: number, over: Partial<Spot> = {}): Spot => ({
  x,
  y: 0,
  z: 64,
  pitch: 0,
  yaw: 90,
  roll: 0,
  width: 256,
  height: 128,
  ...over
})

function temp(t: TestContext): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-advert-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}

function bundleWith(t: TestContext, spots: string): string {
  const bundle = temp(t)
  fs.mkdirSync(path.join(bundle, 'sprites'))
  fs.mkdirSync(path.join(bundle, 'adverts'))
  fs.writeFileSync(
    path.join(bundle, advertSprite),
    writeSprite({ width: 8, height: 4, frames: [new Uint8Array(32)], palette: new Uint8Array(PALETTE_SIZE * 3) })
  )
  fs.writeFileSync(path.join(bundle, advertSpots), spots)
  return bundle
}

test('the editor flag is only FRAG16_ADVERT_EDITOR=1', () => {
  assert.equal(advertEditor({}), false)
  assert.equal(advertEditor({ FRAG16_ADVERT_EDITOR: '0' }), false)
  assert.equal(advertEditor({ FRAG16_ADVERT_EDITOR: 'true' }), false)
  assert.equal(advertEditor({ FRAG16_ADVERT_EDITOR: '1' }), true)
})

test('saved spots replace the repo spots of their map, and an emptied map has none', () => {
  const repo = new Map([
    ['de_dust2', [spot(1), spot(2)]],
    ['de_nuke', [spot(3)]],
    ['cs_office', [spot(4)]]
  ])
  const saved = new Map([
    ['de_dust2', [spot(9)]],
    ['de_nuke', []],
    ['de_inferno', [spot(5)]]
  ])
  const merged = mergeSpots(repo, saved)
  assert.deepEqual([...merged.keys()].sort(), ['cs_office', 'de_dust2', 'de_inferno'])
  assert.deepEqual(merged.get('de_dust2'), [spot(9)])
  assert.deepEqual(merged.get('cs_office'), [spot(4)])
  // Neither input is changed.
  assert.equal(repo.get('de_dust2')?.length, 2)
  assert.equal(saved.get('de_nuke')?.length, 0)
})

test('the saved file is filled in for maps it lacks, and keeps what it has', t => {
  const addons = temp(t)
  const repo = new Map([
    ['de_dust2', [spot(1)]],
    ['de_nuke', [spot(3)]],
    ['cs_office', [spot(4)]]
  ])
  // First launch: everything comes from the repo.
  assert.equal(seedSavedSpots(addons, repo).size, 3)
  assert.equal(readSavedSpots(addons).get('de_nuke')?.length, 1)

  // The editor saved de_dust2 with another spot, and emptied de_nuke. A launch changes neither, nor fills de_nuke again.
  const file = path.join(addons, advertSavedSpots)
  fs.writeFileSync(
    file,
    writeSpots(
      new Map([
        ['de_dust2', [spot(7)]],
        ['de_nuke', []]
      ]),
      '',
      true
    )
  )
  const seeded = seedSavedSpots(addons, repo)
  assert.deepEqual(seeded.get('de_dust2'), [spot(7)])
  assert.deepEqual(seeded.get('de_nuke'), [])
  assert.deepEqual(seeded.get('cs_office'), [spot(4)])
  assert.deepEqual(parseSpots(fs.readFileSync(file, 'utf8')).get('de_dust2'), [spot(7)])
  assert.deepEqual(parseSpots(fs.readFileSync(file, 'utf8')).get('de_nuke'), [])

  // A file nothing can read is kept aside, and the saved spots start again from the repo's.
  fs.writeFileSync(file, 'not a spot\n')
  assert.equal(seedSavedSpots(addons, repo).get('de_dust2')?.length, 1)
  assert.equal(fs.readFileSync(file + '.broken', 'utf8'), 'not a spot\n')
})

test('with the editor on the plugin gets the saved spots, filled in from the bundle', t => {
  const bundle = bundleWith(t, '[de_dust2]\n1 2 3 0 0 0 64 32\n[de_nuke]\n4 5 6 0 0 0 64 32\n')
  const root = temp(t)
  const addons = path.join(root, 'cstrike/addons')
  const config = path.join(addons, 'amxmodx/configs', advertConfig)
  fs.mkdirSync(path.dirname(config), { recursive: true })

  // The editor alone installs it: the plugin isn't chosen.
  installAdvert(root, addons, bundle, false, [], true)
  assert.match(fs.readFileSync(config, 'utf8'), /\[de_dust2\]\n1 2 3 0 0 0 64 32\n\[de_nuke\]\n4 5 6 0 0 0 64 32\n/)

  // What an admin saved wins on the next launch, for the server's maps.
  fs.writeFileSync(
    path.join(addons, advertSavedSpots),
    writeSpots(
      new Map([
        ['de_dust2', [spot(8)]],
        ['de_nuke', [spot(9)]]
      ]),
      '',
      true
    )
  )
  installAdvert(root, addons, bundle, false, ['de_dust2'], true)
  const text = fs.readFileSync(config, 'utf8')
  assert.match(text, /\[de_dust2\]\n8 0 64 0 90 0 256 128\n/)
  assert.doesNotMatch(text, /de_nuke/)

  // Without the editor and the plugin nothing is installed, and the saved file stays.
  installAdvert(root, addons, bundle, false, [], false)
  assert.ok(!fs.existsSync(config))
  assert.ok(fs.existsSync(path.join(addons, advertSavedSpots)))
})

test('the import merges saved spots into the repo file, counts them and lists the maps without', () => {
  const repo =
    '; Header line one.\n; Header line two.\n\n[de_dust2]\n1 2 3 0 0 0 64 32\n\n[de_nuke]\n4 5 6 0 0 0 64 32\n'
  const saved = '[de_dust2]\n1 2 3 0 0 0 64 32\n10 0 0 0 90 0 128 64\n[de_nuke]\n[cs_office]\n7 8 9 0 0 0 64 32\n'
  const result = importSpots(repo, saved, ['de_dust2', 'de_nuke', 'cs_office', 'de_inferno'])
  assert.deepEqual(result.counts, [
    ['cs_office', 1],
    ['de_dust2', 2]
  ])
  assert.deepEqual(result.without, ['de_nuke', 'de_inferno'])
  assert.ok(result.text.startsWith('; Header line one.\n; Header line two.\n\n[cs_office]\n7 8 9 0 0 0 64 32\n'))
  assert.ok(result.text.endsWith('\n'))
  assert.deepEqual(
    parseSpots(result.text)
      .get('de_dust2')
      ?.map(s => s.x),
    [1, 10]
  )
  // Merging again changes nothing.
  assert.equal(importSpots(result.text, saved, []).text, result.text)
  assert.equal(leadingComment(repo), 'Header line one.\nHeader line two.')
})

test('the import script reads the engine folder, writes the repo file only when it changes, and reports', t => {
  const engine = temp(t)
  const repoFile = path.join(temp(t), 'spots.ini')
  fs.writeFileSync(repoFile, '; Header.\n')
  assert.throws(() => run(engine, repoFile, ['de_dust2']), /No saved spots/)

  fs.mkdirSync(path.dirname(savedFile(engine)), { recursive: true })
  fs.writeFileSync(savedFile(engine), '[de_dust2]\n1 2 3 0 0 0 64 32\n')
  const first = run(engine, repoFile, ['de_dust2', 'de_nuke'])
  assert.match(first[0] ?? '', /^Updated /)
  assert.ok(first.includes('  de_dust2: 1 spot'))
  assert.ok(first.includes('1 maps still have no spots: de_nuke'))
  assert.equal(fs.readFileSync(repoFile, 'utf8'), '; Header.\n\n[de_dust2]\n1 2 3 0 0 0 64 32\n')

  const again = run(engine, repoFile, ['de_dust2'])
  assert.match(again[0] ?? '', /already up to date/)
  assert.equal(again.at(-1), 'Every map has spots.')
  fs.writeFileSync(savedFile(engine), '[de_dust2]\nbad\n')
  assert.throws(() => run(engine, repoFile), /Line 2/)
})
