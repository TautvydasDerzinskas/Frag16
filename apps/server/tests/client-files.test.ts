import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import net, { type AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { advertSprite, installAdvert, spriteName } from '../src/main/advert.ts'
import { clientPaths, createClientFiles, MAX_FILES, PACK_STAMP, packStamp } from '../src/main/client-files.ts'
import { PALETTE_SIZE, writeSprite } from '../src/shared/sprite.ts'
import { listenOnGamePort } from '../src/main/game-port.ts'

/** A server's cstrike folder with `files` written into it, each holding its own name. */
function folder(files: string[]) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-client-files-'))
  for (const name of files) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), name)
  }
  return { root, remove: () => fs.rmSync(root, { recursive: true, force: true }) }
}

const sha = (text: string) => createHash('sha256').update(text).digest('hex')

test("only files a player's game may download are listed, in a stable order", t => {
  const { root, remove } = folder([
    'sound/misc/ultimate.wav',
    'sound/zombie/Brains.WAV',
    'models/player/zombie/zombie.mdl',
    'sprites/flare.spr',
    'maps/zm_test.bsp',
    'maps/zm_test.res',
    'gfx/env/zmup.tga',
    'overviews/zm_test.txt',
    'zm_test.wad',
    'server.cfg',
    'motd.txt',
    'mapcycle.txt',
    'liblist.gam',
    'maps/zm_test.cfg',
    'addons/amxmodx/configs/users.ini',
    'addons/amxmodx/sound/hidden.wav',
    'dlls/cs.so',
    'cl_dlls/client.dll',
    'logs/L1214.log'
  ])
  t.after(remove)
  assert.deepEqual(clientPaths(root), [
    'gfx/env/zmup.tga',
    'maps/zm_test.bsp',
    'maps/zm_test.res',
    'models/player/zombie/zombie.mdl',
    'overviews/zm_test.txt',
    'sound/misc/ultimate.wav',
    'sound/zombie/Brains.WAV',
    'sprites/flare.spr',
    'zm_test.wad'
  ])
})

test('the advertisement sprite is listed with its SHA-256 like any other game file', async t => {
  const bundle = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-advert-bundle-'))
  const engine = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-advert-engine-'))
  t.after(() => {
    fs.rmSync(bundle, { recursive: true, force: true })
    fs.rmSync(engine, { recursive: true, force: true })
  })
  fs.mkdirSync(path.join(bundle, 'sprites'))
  fs.writeFileSync(
    path.join(bundle, advertSprite),
    writeSprite({ width: 4, height: 2, frames: [new Uint8Array(8)], palette: new Uint8Array(PALETTE_SIZE * 3) })
  )
  fs.mkdirSync(path.join(engine, 'cstrike/addons/amxmodx/configs'), { recursive: true })
  installAdvert(engine, path.join(engine, 'cstrike/addons'), bundle, true)
  const bytes = fs.readFileSync(path.join(bundle, advertSprite))
  const files = await createClientFiles(path.join(engine, 'cstrike'), () => null)()
  assert.deepEqual(files.files, [
    {
      path: `sprites/${spriteName(bytes)}`,
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex')
    }
  ])
})

test('a link in the folder is never followed out of it', t => {
  const { root, remove } = folder(['sound/own.wav'])
  const outside = folder(['secret.wav', 'sound/secret.wav'])
  t.after(() => {
    remove()
    outside.remove()
  })
  fs.symlinkSync(path.join(outside.root, 'sound'), path.join(root, 'sound', 'linked'))
  fs.symlinkSync(path.join(outside.root, 'secret.wav'), path.join(root, 'sound', 'secret.wav'))
  assert.deepEqual(clientPaths(root), ['sound/own.wav'])
})

test('a folder with more files than a manifest takes lists the first ones only', t => {
  const { root, remove } = folder([])
  t.after(remove)
  fs.mkdirSync(path.join(root, 'sound'))
  for (let i = 0; i < MAX_FILES + 5; i++)
    fs.writeFileSync(path.join(root, 'sound', `s${String(i).padStart(5, '0')}.wav`), '')
  assert.equal(clientPaths(root).length, MAX_FILES)
})

test("the map pack is named by its archive's SHA-256, from its stamp", t => {
  const { root, remove } = folder([])
  t.after(remove)
  assert.equal(packStamp(null), null)
  assert.equal(packStamp(root), null)
  fs.writeFileSync(path.join(root, PACK_STAMP), 'not a hash\n')
  assert.equal(packStamp(root), null)
  fs.writeFileSync(path.join(root, PACK_STAMP), 'a'.repeat(64) + '\n')
  assert.equal(packStamp(root), 'a'.repeat(64))
})

test('each file is listed with its size and SHA-256, hashed again only once it changes', async t => {
  const { root, remove } = folder(['sound/a.wav', 'models/b.mdl'])
  t.after(remove)
  let clock = 0
  const list = createClientFiles(
    root,
    () => null,
    () => clock
  )
  assert.deepEqual(await list(), {
    version: 1,
    pack: null,
    files: [
      { path: 'models/b.mdl', size: 12, sha256: sha('models/b.mdl') },
      { path: 'sound/a.wav', size: 11, sha256: sha('sound/a.wav') }
    ]
  })

  // Within a few seconds the same listing answers, even after a change.
  fs.writeFileSync(path.join(root, 'sound', 'a.wav'), 'changed, and longer')
  assert.equal((await list()).files[1]?.size, 11)

  clock += 10000
  const later = await list()
  assert.deepEqual(later.files[1], { path: 'sound/a.wav', size: 19, sha256: sha('changed, and longer') })
})

async function freePort(): Promise<number> {
  const server = net.createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  await new Promise(resolve => server.close(resolve))
  return port
}

function request(port: number, method: string) {
  return new Promise<{ code: number; body: string }>((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/frag16/files', method, agent: false }, res => {
      let body = ''
      res.on('data', chunk => (body += chunk))
      res.on('end', () => resolve({ code: res.statusCode ?? 0, body }))
    })
    req.on('error', reject)
    req.end()
  })
}

test("the game port lists the server's own files while it's online", async t => {
  const { root, remove } = folder(['sound/a.wav'])
  t.after(remove)
  const list = createClientFiles(root, () => null)
  let online = true
  const port = await freePort()
  const server = await listenOnGamePort(
    port,
    { status: () => undefined, file: () => undefined, files: () => (online ? list() : undefined) },
    '127.0.0.1'
  )
  t.after(() => server.close())

  const got = await request(port, 'GET')
  assert.equal(got.code, 200)
  assert.deepEqual(JSON.parse(got.body), {
    version: 1,
    pack: null,
    files: [{ path: 'sound/a.wav', size: 11, sha256: sha('sound/a.wav') }]
  })
  assert.equal((await request(port, 'POST')).code, 404)
  online = false
  assert.equal((await request(port, 'GET')).code, 503)
})
