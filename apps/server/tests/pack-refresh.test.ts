import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { PACK_STAMP, packStamp } from '../src/main/client-files.ts'
import { defaults, saveSettings, validate } from '../src/main/config.ts'
import { createController } from '../src/main/controller.ts'
import { createFleet } from '../src/main/fleet.ts'
import { extraMaps } from '../src/games/cs16/map-pack.ts'
import { MAP_PACK } from '../src/main/pack-archive.ts'
import { packRelease } from '../src/main/pack-download.ts'
import { createPackStore } from '../src/main/pack-store.ts'
import { tar } from '../src/main/runtime.ts'
import { packLabel } from '../src/renderer/map-pack-view.ts'
import { mapGroups, mapsFor } from '../src/games/cs16/maps.ts'

function write(file: string, value: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, value)
}

function fixture(t: TestContext) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-refresh-'))
  t.after(() => fs.rmSync(data, { force: true, recursive: true }))
  const pack = path.join(data, 'bundled')
  write(path.join(pack, PACK_STAMP), MAP_PACK.sha256)
  write(path.join(pack, 'cstrike/maps/de_mirage.bsp'), 'original')
  write(path.join(pack, 'cstrike/maps/de_retired.bsp'), 'retired')
  write(path.join(pack, 'cstrike/old.wad'), 'retained')
  write(path.join(pack, 'graphs/de_retired.graph'), 'retained')
  const src = path.join(data, 'source')
  for (const map of ['de_mirage', 'de_new', 'gg_new', 'zm_new'])
    write(path.join(src, 'cstrike/maps', map + '.bsp'), 'fresh')
  write(path.join(src, 'graphs/de_mirage.graph'), 'fresh')
  const archive = path.join(data, 'pack.tar.gz')
  execFileSync(tar, ['-czf', archive, '-C', src, 'cstrike', 'graphs'])
  const bytes = fs.readFileSync(archive)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const asset = { name: 'frag16-maps-9.0.0.tar.gz', size: bytes.length, digest: 'sha256:' + sha256 }
  const metadata = { tag_name: 'v9.0.0', assets: [asset] }
  let downloads = 0
  const fetcher: typeof fetch = async url => {
    if (String(url).endsWith('/releases/latest')) return Response.json(metadata)
    assert.equal(
      String(url),
      'https://github.com/TautvydasDerzinskas/frag16-maps/releases/download/v9.0.0/' + asset.name
    )
    downloads++
    return new Response(bytes)
  }
  return { data, pack, sha256, fetcher, metadata, asset, bytes, downloads: () => downloads }
}

test('the release needs a stable version, the matching asset and its digest, and respects the build pin', t => {
  const { metadata, asset } = fixture(t)
  for (const bad of [
    null,
    { ...metadata, tag_name: 'v9.0.1' },
    { ...metadata, prerelease: true },
    { ...metadata, assets: [{ ...asset, digest: null }] },
    { ...metadata, assets: [{ ...asset, size: -1 }] }
  ])
    assert.throws(() => packRelease(bad))
  assert.throws(
    () => packRelease({ tag_name: 'v' + MAP_PACK.version, assets: [{ ...asset, name: path.basename(MAP_PACK.url) }] }),
    /pins/
  )
})

test('desktop highlights a newer pack, keeps retired maps and repairs the same version on demand', async t => {
  const { data, pack, sha256, fetcher, downloads } = fixture(t)
  const host = {
    root: path.join(data, 'engine'),
    file: path.join(data, 'server.json'),
    hasTray: false,
    bundle: null,
    pack
  }
  const app = createController({ ...host, packFetch: fetcher })
  t.after(() => app.close())
  await new Promise<void>(resolve => app.server.once('refresh', resolve))
  assert.match(packLabel(app.snapshot().mapPack), /v9.0.0 available/)
  assert.equal(downloads(), 0)
  await app.handlers.refreshMaps(undefined)
  const first = app.pack()!
  assert.equal(packStamp(first), sha256)
  assert.equal(app.snapshot().mapPack.available, null)
  assert.equal(fs.readFileSync(path.join(pack, 'cstrike/maps/de_mirage.bsp'), 'utf8'), 'original')
  assert.equal(fs.readFileSync(path.join(first, 'cstrike/maps/de_mirage.bsp'), 'utf8'), 'fresh')
  assert.equal(fs.readFileSync(path.join(first, 'cstrike/old.wad'), 'utf8'), 'retained')
  assert.equal(fs.readFileSync(path.join(first, 'graphs/de_retired.graph'), 'utf8'), 'retained')
  assert.ok(app.snapshot().maps.includes('de_retired'))
  assert.ok(app.snapshot().maps.includes('de_new'))
  assert.ok(!app.snapshot().maps.includes('zm_new'))
  write(path.join(first, 'cstrike/maps/de_new.bsp'), 'damaged')
  await app.handlers.refreshMaps(undefined)
  assert.equal(downloads(), 2)
  assert.equal(fs.readFileSync(path.join(app.pack()!, 'cstrike/maps/de_new.bsp'), 'utf8'), 'fresh')
  const settings = {
    ...defaults(),
    map: 'de_new',
    rotate: true,
    pool: [
      { map: 'de_new', minutes: 10 },
      { map: 'de_retired', minutes: 15 }
    ]
  }
  saveSettings(host.file, settings, app.pack())
  await app.close()
  const reopened = createController(host)
  t.after(() => reopened.close())
  assert.equal(reopened.pack(), app.pack())
  assert.deepEqual(reopened.settings(), settings)
})

test('the container and server pages share one refresh while each running server keeps its own files', async t => {
  const { data, pack, fetcher, downloads } = fixture(t)
  const fleet = createFleet({
    data,
    folder: () => path.join(data, 'game'),
    webPort: 8080,
    host: { pack, packFetch: fetcher, hasTray: false, bundle: null }
  })
  t.after(() => fleet.close())
  await fleet.handlers.addServer({ name: 'Second', mode: 'classic', port: 27016, slots: 18, from: null })
  const first = fleet.get(1)!
  const second = fleet.get(2)!
  first.server.update('Starting')
  const refreshing = fleet.handlers.refreshMaps(undefined)
  assert.ok(second.snapshot().mapPack.downloading)
  await Promise.all([refreshing, second.handlers.refreshMaps(undefined)])
  assert.equal(downloads(), 1)
  assert.ok(fleet.view().mapPack.pending)
  assert.match(packLabel(first.snapshot().mapPack), /Restart/)
  assert.equal(first.pack(), pack)
  assert.ok(!first.snapshot().maps.includes('de_new'))
  assert.ok(second.snapshot().maps.includes('de_new'))
  assert.ok(!second.snapshot().mapPack.pending)
  first.server.update('Offline')
  assert.equal(first.pack(), second.pack())
  assert.ok(!fleet.view().mapPack.pending)
  first.server.update('Starting')
  second.server.update('Starting')
  const mounted = first.pack()!
  await fleet.handlers.refreshMaps(undefined)
  first.server.update('Offline')
  assert.notEqual(first.pack(), mounted)
  assert.ok(fs.existsSync(mounted))
  second.server.update('Offline')
  assert.equal(second.pack(), first.pack())
})

test('a bad download leaves the installed pack and its pointer intact, and a retry is possible', async t => {
  const { data, pack, fetcher, bytes, asset } = fixture(t)
  const store = createPackStore(data, pack, fetcher, () => {})
  t.after(() => store.close())
  await store.refresh()
  const installed = store.current()
  bytes[0] = bytes[0]! ^ 1
  await assert.rejects(store.refresh(), /SHA-256/)
  assert.equal(store.current(), installed)
  assert.equal(store.view().downloading, false)
  assert.equal(createPackStore(data, pack, undefined, () => {}).current(), installed)
  asset.size--
  await assert.rejects(store.refresh(), /published size/)
  assert.equal(fs.readdirSync(path.join(data, 'map-packs')).length, 2)
})

test('only safe extra BSP names are selectable, with new mode maps in the right group', t => {
  const { pack } = fixture(t)
  for (const map of ['gg_new', 'zm_new', 'bad;name', 'de_dust2'])
    write(path.join(pack, 'cstrike/maps', map + '.bsp'), 'map')
  const extra = extraMaps(pack)
  assert.deepEqual(extra, ['de_retired', 'gg_new', 'zm_new'])
  for (const mode of ['classic', 'zombie', 'gungame'] as const) {
    const maps = mapsFor(mode, extra)
    assert.equal(maps.includes('gg_new'), mode === 'gungame')
    assert.equal(maps.includes('zm_new'), mode === 'zombie')
    assert.deepEqual(
      mapGroups(maps, mode).flatMap(group => group.maps),
      maps
    )
  }
  assert.throws(() => validate({ ...defaults(), map: 'bad;name' }, pack), /supported map/)
  assert.throws(() => validate({ ...defaults(), map: 'de_absent' }, pack), /supported map/)
})

test('a later bundled pack upgrades a saved copy without losing retired files', async t => {
  const { data, pack } = fixture(t)
  const saved = path.join(data, 'map-packs', 'pack-before', 'files')
  write(path.join(data, 'map-packs/current.json'), JSON.stringify({ name: 'pack-before', version: '0.0.1' }))
  write(path.join(saved, PACK_STAMP), 'c'.repeat(64))
  write(path.join(saved, 'cstrike/maps/de_previous.bsp'), 'previous')
  write(path.join(saved, 'cstrike/maps/de_mirage.bsp'), 'old')
  const store = createPackStore(data, pack, undefined, () => {})
  assert.equal(store.view().version, MAP_PACK.version)
  assert.equal(packStamp(store.current()), MAP_PACK.sha256)
  assert.equal(fs.readFileSync(path.join(store.current()!, 'cstrike/maps/de_mirage.bsp'), 'utf8'), 'original')
  assert.ok(extraMaps(store.current()).includes('de_previous'))
  await store.close()
  assert.ok(!fs.existsSync(saved))
})

test('shutting down cancels an active refresh and leaves the bundled pack in place', async t => {
  const { data, pack, metadata } = fixture(t)
  const started = Promise.withResolvers<void>()
  const fetcher: typeof fetch = async (url, options) => {
    if (String(url).endsWith('/latest')) return Response.json(metadata)
    started.resolve()
    return new Promise((_resolve, reject) =>
      options?.signal?.addEventListener('abort', () => reject(Error('cancelled')))
    )
  }
  const store = createPackStore(data, pack, fetcher, () => {})
  const refresh = assert.rejects(store.refresh(), /cancelled/)
  await started.promise
  await store.close()
  await refresh
  assert.deepEqual(fs.readdirSync(path.join(data, 'map-packs')), [])
  assert.equal(store.current(), pack)
  await assert.rejects(store.refresh(), /stopping/)
})
