import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createAdvertStore, hashOf } from '../src/main/advert-store.ts'
import { advertId, advertSprite, installAdvert, spriteName } from '../src/main/advert.ts'
import { catalog, validateAmxx } from '../src/games/cs16/amxx.ts'
import { defaults } from '../src/main/config.ts'
import { createController, type Host } from '../src/main/controller.ts'
import { imageToSprite } from '../src/shared/advert-image.ts'
import {
  describeSprite,
  fromBase64,
  pictureOf,
  pictureSummary,
  pictureValue,
  toBase64
} from '../src/shared/advert-picture.ts'
import { pictureFileProblem, pictureMeta } from '../src/renderer/view.ts'
import { writeSprite } from '../src/shared/sprite.ts'

const temp = (t: test.TestContext) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-advert-picture-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

/** A picture of `width` x `height` pixels in one colour, with `clear` of its pixels see-through. */
function picture(width: number, height: number, color: [number, number, number], clear = 0) {
  const data = new Uint8Array(width * height * 4)
  for (let at = 0; at < width * height; at++) data.set([...color, at < clear ? 0 : 255], at * 4)
  return { width, height, data }
}

const sprite = (color: [number, number, number], clear = 0) => imageToSprite(picture(16, 8, color, clear))

test('a picture setting takes a stored hash or the placeholder, and an unknown value is the placeholder', () => {
  const hash = 'a'.repeat(64)
  assert.equal(pictureValue(hash), hash)
  for (const value of ['', 'A'.repeat(64), 'a'.repeat(63), '../' + 'a'.repeat(61), 7, undefined, null]) {
    assert.equal(pictureValue(value), '')
  }
  const picture = catalog.find(plugin => plugin.id === advertId)?.options?.find(option => option.id === 'picture')
  assert.equal(picture?.kind, 'picture')
  assert.deepEqual(picture?.choices, [])
  // Profiles saved before the setting existed still load, with the placeholder.
  const old = validateAmxx({ enabled: true, plugins: [advertId] })
  assert.equal(pictureOf(old.options), '')
  assert.equal(pictureOf(validateAmxx({ ...old, options: { [advertId]: { picture: hash } } }).options), hash)
  assert.equal(pictureOf(validateAmxx({ ...old, options: { [advertId]: { picture: 'nonsense' } } }).options), '')
})

test('pixels and sprites travel as base64', () => {
  const bytes = Uint8Array.from({ length: 70000 }, (_, at) => at % 251)
  assert.deepEqual(fromBase64(toBase64(bytes)), bytes)
  assert.equal(toBase64(new Uint8Array()), '')
})

test('a sprite is described as the pixels the game draws, with see-through ones clear', () => {
  const solid = sprite([200, 40, 40])
  const info = describeSprite(solid.bytes, 'abc')
  assert.deepEqual([info.hash, info.width, info.height, info.transparent, info.colors], ['abc', 16, 8, false, 1])
  assert.equal(info.bytes, solid.bytes.length)
  const pixels = fromBase64(info.pixels)
  assert.equal(pixels.length, 16 * 8 * 4)
  assert.ok(Math.abs(pixels[0]! - 200) <= 8 && pixels[3] === 255)

  const clear = describeSprite(sprite([10, 200, 10], 16).bytes)
  assert.equal(clear.transparent, true)
  assert.deepEqual([...fromBase64(clear.pixels).subarray(0, 4)], [0, 0, 0, 0])
  assert.equal(fromBase64(clear.pixels)[16 * 4 + 3], 255)
})

test('the store keeps a picture by the hash of its sprite and removes the ones nobody uses', t => {
  const dir = path.join(temp(t), 'adverts')
  let used: (string | undefined)[] = []
  const store = createAdvertStore(dir, () => used)
  const a = sprite([255, 0, 0]).bytes
  const b = sprite([0, 0, 255]).bytes
  const hashA = store.save(a)
  assert.equal(hashA, hashOf(a))
  assert.equal(store.save(a), hashA, 'the same picture is one file')
  const hashB = store.save(b)
  assert.notEqual(hashA, hashB)
  assert.deepEqual(fs.readdirSync(dir).sort(), [hashA + '.spr', hashB + '.spr'].sort())
  assert.deepEqual(store.read(hashA), a)
  assert.equal(store.has(hashB), true)

  used = [hashB, undefined, '']
  store.clean()
  assert.deepEqual(fs.readdirSync(dir), [hashB + '.spr'])
  assert.equal(store.has(hashA), false)
  used = []
  store.clean()
  assert.deepEqual(fs.readdirSync(dir), [])
})

test("the store refuses what isn't a sprite or a hash, and leaves other files alone", t => {
  const dir = temp(t)
  const store = createAdvertStore(dir, () => [])
  assert.throws(() => store.save(new Uint8Array([1, 2, 3])))
  assert.equal(store.has('../x'), false)
  assert.equal(store.read('b'.repeat(64)), undefined)
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'keep')
  fs.writeFileSync(path.join(dir, 'c'.repeat(64) + '.spr'), 'not a sprite')
  assert.equal(store.has('c'.repeat(64)), false, 'a damaged file is not a picture')
  store.clean()
  assert.deepEqual(fs.readdirSync(dir), ['notes.txt'])
})

test('clean-up removes nothing when the servers cannot be asked', t => {
  const dir = temp(t)
  const store = createAdvertStore(dir, () => {
    throw Error('busy')
  })
  const hash = store.save(sprite([1, 2, 3]).bytes)
  assert.throws(() => store.clean(), /busy/)
  assert.equal(store.has(hash), true)
})

test("a server installs the host's own sprite in place of the placeholder", t => {
  const root = temp(t)
  const addons = path.join(root, 'cstrike/addons')
  const bundle = path.join(root, 'bundle')
  fs.mkdirSync(path.join(bundle, 'sprites'), { recursive: true })
  const placeholder = writeSprite({ width: 8, height: 4, frames: [new Uint8Array(32)], palette: new Uint8Array(768) })
  fs.writeFileSync(path.join(bundle, advertSprite), placeholder)
  fs.mkdirSync(path.join(addons, 'amxmodx/configs'), { recursive: true })
  const own = sprite([9, 99, 199]).bytes
  installAdvert(root, addons, bundle, true, [], false, own)
  const name = spriteName(own)
  assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(root, 'cstrike/sprites', name))), own)
  const config = fs.readFileSync(path.join(addons, 'amxmodx/configs/frag16_advert.ini'), 'utf8')
  assert.match(config, new RegExp(`sprite sprites/${name}`))
  assert.match(config, /size 16 8/)
  // Back to the placeholder: the host's sprite file is removed from the server.
  installAdvert(root, addons, bundle, true)
  assert.equal(fs.existsSync(path.join(root, 'cstrike/sprites', name)), false)
  assert.equal(fs.existsSync(path.join(root, 'cstrike/sprites', spriteName(placeholder))), true)
})

test('the picture setting reads as a summary badge and a one-line description', () => {
  assert.equal(pictureSummary('', 12), 'frag16.com placeholder, 12 maps with spots')
  assert.equal(pictureSummary('a'.repeat(64), 1), 'Custom picture, 1 map with spots')
  assert.equal(pictureSummary('', 0), 'frag16.com placeholder, 0 maps with spots')
  assert.equal(pictureSummary('a'.repeat(64), undefined), 'Custom picture')
  assert.equal(
    pictureMeta({ hash: 'x', width: 256, height: 128, transparent: false, colors: 41, bytes: 12 * 1024, pixels: '' }),
    '256×128 · 41 colours · transparent: no · 12 KB'
  )
  assert.match(
    pictureMeta({ hash: 'x', width: 2, height: 1, transparent: true, colors: 1, bytes: 10, pixels: '' }),
    /1 colour · transparent: yes · 1 KB/
  )
})

test('a file that is not a small enough picture is refused with a reason', () => {
  assert.equal(pictureFileProblem({ name: 'a.png', type: 'image/png', size: 1000 }), undefined)
  assert.equal(pictureFileProblem({ name: 'a.gif', type: '', size: 1000 }), undefined, 'a file with no type is tried')
  assert.match(
    pictureFileProblem({ name: 'a.pdf', type: 'application/pdf', size: 10 }) ?? '',
    /a\.pdf is not a picture/
  )
  assert.match(pictureFileProblem({ name: 'a.png', type: 'image/png', size: 9 * 1024 * 1024 }) ?? '', /under 8 MB/)
})

function host(t: test.TestContext, extra: Partial<Host> = {}): Host {
  const folder = temp(t)
  return {
    root: path.join(folder, 'engine'),
    file: path.join(folder, 'server.json'),
    bundle: null,
    hasTray: false,
    ...extra
  }
}

const upload = (width: number, height: number, color: [number, number, number]) => {
  const { data } = picture(width, height, color)
  return { width, height, data: toBase64(data) }
}

test('the controller stores an uploaded picture as a sprite and answers with how it looks', t => {
  const controller = createController(host(t))
  const info = controller.handlers.advertPicture(upload(256, 128, [30, 120, 220])) as ReturnType<typeof describeSprite>
  assert.match(info.hash, /^[0-9a-f]{64}$/)
  assert.deepEqual([info.width, info.height, info.transparent], [256, 128, false])
  const again = controller.handlers.advertPreview(info.hash) as ReturnType<typeof describeSprite>
  assert.deepEqual(again, info)
  // A bigger picture is fitted, keeping its shape.
  const big = controller.handlers.advertPicture(upload(512, 512, [1, 2, 3])) as ReturnType<typeof describeSprite>
  assert.deepEqual([big.width, big.height], [128, 128])
})

test('the controller refuses a picture whose bytes do not fit its size, and a hash it does not hold', t => {
  const controller = createController(host(t))
  assert.throws(
    () => controller.handlers.advertPicture({ ...upload(4, 4, [0, 0, 0]), width: 5 }),
    /wrong number of bytes/
  )
  assert.throws(() => controller.handlers.advertPicture({ width: 4, height: 4 }), /raw RGBA/)
  assert.throws(() => controller.handlers.advertPicture({ ...upload(4, 4, [0, 0, 0]), width: 1.5 }), /whole number/)
  assert.throws(() => controller.handlers.advertPreview('f'.repeat(64)), /no longer stored/)
  assert.throws(() => controller.handlers.advertPreview('../../etc/passwd'), /no longer stored/)
  assert.throws(() => controller.handlers.advertPreview(7), /no longer stored/)
  const settings = controller.settings()
  const options = { ...settings.amxx.options, [advertId]: { picture: 'f'.repeat(64) } }
  assert.throws(
    () => controller.handlers.save({ ...settings, amxx: { ...settings.amxx, options } }),
    /no longer stored/
  )
})

test('the placeholder is previewed from the bundle', t => {
  const bundle = path.join(temp(t), 'bundle')
  fs.mkdirSync(path.join(bundle, 'sprites'), { recursive: true })
  fs.writeFileSync(path.join(bundle, advertSprite), sprite([5, 5, 5]).bytes)
  const info = createController(host(t, { bundle })).handlers.advertPreview('') as ReturnType<typeof describeSprite>
  assert.deepEqual([info.hash, info.width, info.height], ['', 16, 8])
  assert.throws(() => createController(host(t)).handlers.advertPreview(''), /unavailable/)
  assert.equal(defaults().amxx.options[advertId]?.picture ?? '', '')
})
