import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { checkCachedEngine, releaseKey } from '../scripts/engine-release.ts'
import { engineDigest } from '../scripts/install-engine.ts'
import { STAMP } from '../src/web/seed.ts'
import {
  botLibrary,
  botPath,
  botsInstalled,
  build,
  clientFiles,
  extractBots,
  install,
  installBots,
  installed,
  releaseDigests
} from '../src/main/runtime.ts'

function temp(t: TestContext): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-runtime-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}

// The system tar that Frag16 Server extracts with also writes each kind of FWGS release: .tar.xz and .zip on macOS,
// .tar.gz on Linux, .7z and .zip on Windows.
const tar =
  process.platform === 'win32'
    ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : '/usr/bin/tar'

/**
 * Packs these files (relative paths) into an archive of the kind its name says, as the FWGS releases are. With a
 * `top` folder they sit inside it, as in the Linux engine download.
 */
function pack(folder: string, name: string, files: string[], top = ''): Buffer {
  const source = path.join(folder, name + '-files')
  for (const file of files) {
    fs.mkdirSync(path.join(source, top, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(source, top, file), file)
  }
  const archive = path.join(folder, name)
  execFileSync(tar, ['-a', '-cf', archive, '-C', source, ...(top ? [top] : files)])
  return fs.readFileSync(archive)
}

const digest = (data: Buffer) => 'sha256:' + createHash('sha256').update(data).digest('hex')

type Request = { url: string; authorization: string | null }

/**
 * Serves these release files the way GitHub does: a release listing with SHA-256 digests, then each file. Returns the
 * requests made.
 */
function serve(t: TestContext, files: Record<string, Buffer>): Request[] {
  const requests: Request[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    const url = String(input)
    requests.push({ url, authorization: new Headers(init?.headers).get('authorization') })
    if (url.includes('/releases/tags/')) {
      return Response.json({
        assets: Object.entries(files).map(([name, data]) => ({ name, size: data.length, digest: digest(data) }))
      })
    }
    const data = files[url.slice(url.lastIndexOf('/') + 1)]
    return data ? new Response(new Uint8Array(data)) : new Response('', { status: 404 })
  })
  return requests
}

test('YaPB is the file FWGS ships beside each game library', () => {
  assert.equal(botLibrary('cs_arm64.dylib'), 'yapb_arm64.dylib')
  assert.equal(botLibrary('cs_amd64.dylib'), 'yapb_amd64.dylib')
  assert.equal(botLibrary('cs_amd64.so'), 'yapb_amd64.so')
  assert.equal(botLibrary('mp_amd64.dll'), 'yapb_amd64.dll')
  assert.deepEqual(clientFiles('mp_amd64.dll'), ['cstrike/dlls/mp_amd64.dll', 'cstrike/cl_dlls/client_amd64.dll'])
})

// tar can stop part way through YaPB (a full disk) and leave part of the library. botsInstalled only checks the file
// is there, so Install bots then skipped the download and a launch could load the broken library.
test('a failed YaPB extraction leaves no part of the library', { skip: !build }, async t => {
  assert.ok(botPath)
  const target = temp(t)
  const partial = path.join(target, 'cstrike', botPath)
  fs.mkdirSync(path.dirname(partial), { recursive: true })
  fs.writeFileSync(partial, 'part of a library')
  const lines: string[] = []
  await extractBots(path.join(target, 'missing.zip'), target, message => {
    lines.push(message)
  })
  assert.equal(fs.existsSync(partial), false)
  assert.equal(botsInstalled(target), false)
  assert.match(lines.join('\n'), /bots are unavailable/)
})

/** The Linux engine download keeps its files in one folder, which the installer strips. */
const engineTop = process.platform === 'linux' ? 'xashds-linux-amd64' : ''

test(
  'installing the engine also installs YaPB, and installs without it when a download lacks it',
  { skip: !build },
  async t => {
    assert.ok(build && botPath)
    const [engine, client, binary, game] = build
    const folder = temp(t)
    const withBots = {
      [engine]: pack(folder, engine, [binary], engineTop),
      [client]: pack(folder, client, [...clientFiles(game), 'cstrike/' + botPath, 'cstrike/dlls/other.txt'])
    }
    serve(t, withBots)
    const root = path.join(folder, 'engine')
    const lines: string[] = []
    await install(root, message => lines.push(message))
    assert.ok(installed(root))
    assert.ok(botsInstalled(root))
    // Only the files Frag16 Server needs come out of the CS module download.
    assert.ok(!fs.existsSync(path.join(root, 'cstrike/dlls/other.txt')))
    assert.match(lines.at(-1) ?? '', /YaPB/)

    t.mock.restoreAll()
    const bare = path.join(folder, 'bare')
    fs.mkdirSync(path.join(folder, 'old'))
    serve(t, { ...withBots, [client]: pack(path.join(folder, 'old'), client, clientFiles(game)) })
    const errors: string[] = []
    await install(bare, (message, level) => {
      if (level === 'error') errors.push(message)
    })
    assert.ok(installed(bare))
    assert.ok(!botsInstalled(bare))
    assert.deepEqual(errors, ['This CS module download has no YaPB, so bots are unavailable.'])
  }
)

test('an engine installed before bots gets YaPB from the CS module download alone', { skip: !build }, async t => {
  assert.ok(build && botPath)
  const [, client, binary, game] = build
  const folder = temp(t)
  const root = path.join(folder, 'engine')
  await assert.rejects(
    installBots(root, () => {}),
    /Install the engine first/
  )
  for (const file of [binary, 'cstrike/dlls/' + game]) {
    fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), 'installed')
  }
  const requests = serve(t, { [client]: pack(folder, client, [...clientFiles(game), 'cstrike/' + botPath]) })
  await installBots(root, () => {})
  assert.ok(botsInstalled(root))
  // The engine and game library stay as they were.
  assert.equal(fs.readFileSync(path.join(root, 'cstrike/dlls', game), 'utf8'), 'installed')
  assert.ok(!fs.existsSync(path.join(root, 'cstrike/cl_dlls')))
  assert.ok(requests.every(request => request.url.includes('/cs16-client/')))
  assert.deepEqual(fs.readdirSync(folder).sort(), ['engine', client, client + '-files'].sort())
})

// GitHub answers only 60 anonymous release listings an hour from one address, and CI's shared runners reach that: a 403
// stopped the Docker image build. CI passes its token, which must go to GitHub's API and with nothing else.
test("CI's token goes with FWGS's release listings, never with the downloads", { skip: !build }, async t => {
  assert.ok(build && botPath)
  const [engine, client, binary, game] = build
  const folder = temp(t)
  const files = {
    [engine]: pack(folder, engine, [binary], engineTop),
    [client]: pack(folder, client, [...clientFiles(game), 'cstrike/' + botPath])
  }
  const requests = serve(t, files)
  await install(path.join(folder, 'engine'), () => {}, undefined, 'ci-token')
  const listings = requests.filter(request => request.url.startsWith('https://api.github.com/'))
  assert.equal(listings.length, 2)
  assert.ok(listings.every(request => request.authorization === 'Bearer ci-token'))
  assert.ok(requests.filter(request => !listings.includes(request)).every(request => request.authorization === null))

  // The cache key CI makes from what an install would verify, with the token too.
  requests.length = 0
  assert.deepEqual(await releaseDigests('ci-token'), [digest(files[engine]!), digest(files[client]!)])
  assert.ok(requests.length === 2 && requests.every(request => request.authorization === 'Bearer ci-token'))

  const key = createHash('sha256')
    .update([digest(files[engine]!), digest(files[client]!)].join('\n'))
    .digest('hex')
    .slice(0, 16)
  assert.equal(await releaseKey('ci-token'), key)

  // The app passes no token, and sends none.
  requests.length = 0
  await install(path.join(folder, 'anonymous'), () => {})
  assert.ok(requests.length > 0 && requests.every(request => request.authorization === null))
})

test('CI can use a cached build while FWGS is publishing the platform archives', { skip: !build }, async t => {
  const calls = serve(t, { 'unrelated.flatpak': Buffer.from('other platform') })
  assert.equal(await releaseKey(), 'unavailable')
  assert.ok(calls.every(request => request.url.includes('/releases/tags/')))
})

test('CI propagates release API errors', { skip: !build }, async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 403 }))
  await assert.rejects(releaseKey(), /HTTP 403/)
})

test('CI requires a complete cached engine with its original stamp', { skip: !build }, t => {
  assert.ok(build && botPath)
  const root = temp(t)
  assert.throws(() => checkCachedEngine(root), /No complete cached engine/)
  const [, , binary, library] = build
  fs.mkdirSync(path.join(root, 'cstrike', 'dlls'), { recursive: true })
  fs.writeFileSync(path.join(root, binary), 'engine')
  fs.writeFileSync(path.join(root, 'cstrike', 'dlls', library), 'game')
  fs.writeFileSync(path.join(root, STAMP), engineDigest(root))
  assert.throws(() => checkCachedEngine(root), /No complete cached engine/)
  fs.writeFileSync(path.join(root, 'cstrike', botPath), 'bots')
  fs.writeFileSync(path.join(root, STAMP), engineDigest(root) + '\n')
  checkCachedEngine(root)
  fs.writeFileSync(path.join(root, binary), 'changed')
  assert.throws(() => checkCachedEngine(root), /installation stamp/)
})
