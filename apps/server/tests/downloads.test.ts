import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { clientPath, createDownloads, downloadUrl, validDownloadUrl } from '../src/main/downloads.ts'

/** A server's game folder and the map pack's, laid out as cstrike/, with `files` written into each. */
function folders(files: { server: string[]; pack: string[] }) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-downloads-'))
  const write = (root: string, names: string[]) => {
    for (const name of names) {
      fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
      fs.writeFileSync(path.join(root, name), `${path.basename(root)}:${name}`)
    }
  }
  const server = path.join(top, 'engine', 'cstrike')
  const pack = path.join(top, 'map-pack', 'cstrike')
  write(server, files.server)
  write(pack, files.pack)
  return { top, server, pack, remove: () => fs.rmSync(top, { recursive: true, force: true }) }
}

test("a download's path is a game path in a folder a game client downloads to, with a type it loads", () => {
  assert.deepEqual(clientPath('/maps/csgo_mirage.bsp'), ['maps', 'csgo_mirage.bsp'])
  assert.deepEqual(clientPath('/maps/csgo_mirage.res'), ['maps', 'csgo_mirage.res'])
  assert.deepEqual(clientPath('/de_mirage.wad'), ['de_mirage.wad'])
  assert.deepEqual(clientPath('/models/player/zombie/zombie.mdl'), ['models', 'player', 'zombie', 'zombie.mdl'])
  assert.deepEqual(clientPath('/sound/ambience/wind%20loop.wav'), ['sound', 'ambience', 'wind loop.wav'])
  assert.deepEqual(clientPath('/gfx/env/mirageup.tga'), ['gfx', 'env', 'mirageup.tga'])
  assert.deepEqual(clientPath('/overviews/de_overpass.txt'), ['overviews', 'de_overpass.txt'])
  assert.deepEqual(clientPath('/SPRITES/Zombie.SPR'), ['SPRITES', 'Zombie.SPR'])

  for (const refused of [
    '/server.cfg',
    '/liblist.gam',
    '/motd.txt',
    '/mapcycle.txt',
    '/maps/de_dust2.cfg',
    '/addons/amxmodx/configs/users.ini',
    '/addons/amxmodx/configs/maps.txt',
    '/dlls/cs.so',
    '/cl_dlls/client.dll',
    '/maps/../server.cfg',
    '/maps/%2e%2e/server.cfg',
    '/maps/..%2fserver.cfg',
    '/maps/..%5cserver.cfg',
    '/maps/.',
    '/maps/a%00.bsp',
    '/maps/c:de_dust2.bsp',
    '/maps/%zz.bsp',
    '/maps//de_dust2.bsp',
    '/maps/' + 'a'.repeat(70) + '.bsp',
    '/models/1/2/3/4/5/6/7/x.mdl',
    '/'
  ]) {
    assert.equal(clientPath(refused), undefined, refused)
  }
})

test("a download comes from the server's game folder first, then the map pack, in any case", () => {
  const { server, pack, remove } = folders({
    server: ['maps/de_own.bsp', 'maps/de_both.bsp', 'models/player/hero/hero.mdl', 'server.cfg'],
    pack: ['maps/de_both.bsp', 'maps/csgo_mirage.bsp', 'de_mirage.wad', 'gfx/env/MirageUp.tga']
  })
  try {
    const file = createDownloads([server, pack])
    const read = (pathname: string) => {
      const found = file(pathname)
      return found && fs.readFileSync(found, 'utf8')
    }
    assert.equal(read('/maps/de_own.bsp'), 'cstrike:maps/de_own.bsp')
    assert.equal(file('/maps/de_both.bsp'), fs.realpathSync(path.join(server, 'maps', 'de_both.bsp')))
    assert.equal(file('/maps/csgo_mirage.bsp'), fs.realpathSync(path.join(pack, 'maps', 'csgo_mirage.bsp')))
    assert.equal(file('/de_mirage.wad'), fs.realpathSync(path.join(pack, 'de_mirage.wad')))
    assert.equal(read('/GFX/env/mirageup.TGA'), 'cstrike:gfx/env/MirageUp.tga')
    assert.ok(file('/models/player/hero/hero.mdl'))

    assert.equal(file('/server.cfg'), undefined)
    assert.equal(file('/maps/de_missing.bsp'), undefined)
    assert.equal(file('/models/player'), undefined, 'a folder is not a file')
    assert.equal(createDownloads([])('/maps/de_own.bsp'), undefined)
  } finally {
    remove()
  }
})

test('a link in a game folder that leads out of it is not followed', t => {
  const { top, server, remove } = folders({ server: ['maps/de_own.bsp'], pack: [] })
  try {
    const secret = path.join(top, 'secret.bsp')
    fs.writeFileSync(secret, 'secret')
    try {
      fs.symlinkSync(secret, path.join(server, 'maps', 'de_secret.bsp'))
    } catch {
      t.skip('this system needs rights to make links')
      return
    }
    const file = createDownloads([server])
    assert.equal(file('/maps/de_secret.bsp'), undefined)
    assert.ok(file('/maps/de_own.bsp'))
  } finally {
    remove()
  }
})

test('players download from the address they reach the server at', () => {
  const port = 27016
  const local = { lan: false, listed: false, port }
  const lan = { lan: true, listed: false, port }
  const listed = { lan: true, listed: true, port }
  const addresses = { public: '203.0.113.7', lan: '192.168.1.20' }

  assert.equal(downloadUrl(local, addresses), 'http://127.0.0.1:27016/')
  assert.equal(downloadUrl(local, { ...addresses, host: 'games.example.com' }), 'http://127.0.0.1:27016/')
  assert.equal(downloadUrl(lan, addresses), 'http://192.168.1.20:27016/')
  assert.equal(downloadUrl(listed, addresses), 'http://203.0.113.7:27016/')
  assert.equal(downloadUrl(listed, { ...addresses, host: 'games.example.com' }), 'http://games.example.com:27016/')
  assert.equal(downloadUrl(lan, { ...addresses, host: '10.0.0.5' }), 'http://10.0.0.5:27016/')
  // Until frag16.com says where it lists the server, or without a network, the engine sends the files itself.
  assert.equal(downloadUrl(listed, { lan: '192.168.1.20' }), '')
  assert.equal(downloadUrl(lan, {}), '')
})

test('only an http address ending in / that the console reads as one value is set', () => {
  assert.equal(validDownloadUrl('http://203.0.113.7:27015/'), true)
  assert.equal(validDownloadUrl('https://games.example.com/cstrike/'), true)
  assert.equal(validDownloadUrl('http://203.0.113.7:27015'), false)
  assert.equal(validDownloadUrl('ftp://203.0.113.7/'), false)
  assert.equal(validDownloadUrl('http://x/"; quit; "/'), false)
  assert.equal(validDownloadUrl('http://x/;quit/'), false)
  assert.equal(validDownloadUrl('http://a b/'), false)
  assert.equal(validDownloadUrl('http://x\n/'), false)
  assert.equal(validDownloadUrl(`http://${'a'.repeat(200)}/`), false)
})
