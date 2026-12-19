import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  parseSpot,
  parseSpots,
  sortSpots,
  spotLine,
  spotsFor,
  writeSpots,
  type Spot,
  SpotsError
} from '../src/shared/advert-spots.ts'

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

test('a spot line reads its eight numbers', () => {
  assert.deepEqual(parseSpot('-1024 512 128.5  0 90 0  256 128'), {
    x: -1024,
    y: 512,
    z: 128.5,
    pitch: 0,
    yaw: 90,
    roll: 0,
    width: 256,
    height: 128
  })
})

test('lines that are not spots are rejected, with the line in the message', () => {
  for (const line of [
    '1 2 3 0 90 0 256',
    '1 2 3 0 90 0 256 128 1',
    '1 2 3 0 90 0 0 128',
    '1 2 3 0 90 0 256 4097',
    '1 2 3 0 400 0 256 128',
    '99999 2 3 0 90 0 256 128',
    'a 2 3 0 90 0 256 128',
    '1e3 2 3 0 90 0 256 128',
    'NaN 2 3 0 90 0 256 128'
  ]) {
    assert.throws(() => parseSpot(line), SpotsError, line)
  }
  assert.throws(() => parseSpots('1 2 3 0 90 0 256 128'), /Line 1: a spot comes before any \[map\]/)
  assert.throws(() => parseSpots('[de_dust2]\n1 2 3 0 90 0 256'), /Line 2: a spot has 8 numbers/)
  assert.throws(() => parseSpots('[../etc]\n'), /not a map name/)
})

test('sections are read in lower case, comments and blank lines are skipped, and a repeated section is joined', () => {
  const maps = parseSpots(
    '; header\r\n\r\n[De_Dust2]\r\n1 2 3 0 0 0 64 32 ; first\r\n# other\r\n[cs_office]\r\n4 5 6 0 0 0 64 32\r\n[de_dust2]\r\n7 8 9 0 0 0 64 32\r\n'
  )
  assert.deepEqual([...maps.keys()], ['de_dust2', 'cs_office'])
  assert.deepEqual(
    maps.get('de_dust2')?.map(s => s.x),
    [1, 7]
  )
})

test('writing sorts maps and spots, leaves out empty maps and reads back the same', () => {
  const maps = new Map<string, Spot[]>([
    ['de_dust2', [spot(300), spot(-5.126, { z: 10.5 }), spot(300, { y: -1 })]],
    ['as_oilrig', [spot(1)]],
    ['empty', []]
  ])
  const text = writeSpots(maps, 'Spots\nsecond line')
  assert.equal(
    text,
    '; Spots\n; second line\n\n[as_oilrig]\n1 0 64 0 90 0 256 128\n\n[de_dust2]\n-5.13 0 10.5 0 90 0 256 128\n300 -1 64 0 90 0 256 128\n300 0 64 0 90 0 256 128\n'
  )
  const again = parseSpots(text)
  assert.deepEqual([...again.keys()], ['as_oilrig', 'de_dust2'])
  assert.equal(writeSpots(again, 'Spots\nsecond line'), text)
})

test('sorting is stable for equal spots and does not change the input', () => {
  const a = spot(1, { width: 10 })
  const b = spot(1, { width: 10 })
  const input = [spot(5), a, b]
  const sorted = sortSpots(input)
  assert.equal(sorted[0], a)
  assert.equal(sorted[1], b)
  assert.equal(input[0]?.x, 5)
})

test('writing refuses a map name or spot the plugin could not read', () => {
  assert.throws(() => writeSpots(new Map([['bad name', [spot(1)]]])), /not a map name/)
  assert.throws(() => writeSpots(new Map([['de_dust2', [spot(1, { width: 0 })]]])), /de_dust2: width/)
  assert.throws(() => writeSpots(new Map([['de_dust2', [spot(Number.NaN)]]])), /not a number/)
})

test('spotLine writes whole numbers without decimals and never -0', () => {
  assert.equal(spotLine(spot(-0.001)), '0 0 64 0 90 0 256 128')
})

test('only the spots of the maps named are kept', () => {
  const maps = parseSpots('[de_dust2]\n1 2 3 0 0 0 64 32\n[cs_office]\n4 5 6 0 0 0 64 32\n')
  assert.deepEqual([...spotsFor(maps, ['DE_DUST2', 'de_nuke']).keys()], ['de_dust2'])
})

test('the checked-in spots file reads, and every spot in it can be placed', () => {
  const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../native/adverts/spots.ini')
  const maps = parseSpots(fs.readFileSync(file, 'utf8'))
  for (const [map, spots] of maps) assert.ok(spots.length, map)
})

test('an empty section is written only when asked, so a map emptied in the editor stays empty', () => {
  const maps = new Map([
    ['de_dust2', [spot(1)]],
    ['de_nuke', []]
  ])
  assert.equal(writeSpots(maps), '[de_dust2]\n1 0 64 0 90 0 256 128\n')
  const kept = writeSpots(maps, '', true)
  assert.match(kept, /\[de_nuke\]\n$/)
  assert.deepEqual(parseSpots(kept).get('de_nuke'), [])
})
