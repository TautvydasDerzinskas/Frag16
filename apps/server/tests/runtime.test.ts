import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { checkEngine, engineDigest } from '../scripts/install-engine.ts'
import { withPin } from '../scripts/pin-engine.ts'
import { ENGINE_PIN, type EnginePin } from '../src/main/engine-pin.ts'
import { STAMP } from '../src/web/seed.ts'
import {
  botLibrary,
  botPath,
  botsInstalled,
  build,
  builds,
  clientFiles,
  extractBots,
  install,
  installBots,
  installed,
  outdated,
  RELEASE_FILE,
  updateEngine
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

/** Serves these files as an engine release. Returns its pin and the addresses asked for. */
function serve(t: TestContext, files: Record<string, Buffer>): { pin: EnginePin; requests: string[] } {
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = String(input)
    requests.push(url)
    const data = files[url.slice(url.lastIndexOf('/') + 1)]
    return data ? new Response(new Uint8Array(data)) : new Response('', { status: 404 })
  })
  const pinned = Object.entries(files).map(([name, data]) => [
    name,
    { size: data.length, sha256: createHash('sha256').update(data).digest('hex') }
  ])
  const pin = {
    release: 'engine-test',
    engine: '',
    client: '',
    files: Object.fromEntries(pinned) as EnginePin['files']
  }
  return { pin, requests }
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
    const { pin } = serve(t, withBots)
    const root = path.join(folder, 'engine')
    const lines: string[] = []
    await install(root, message => lines.push(message), undefined, pin)
    assert.ok(installed(root))
    assert.ok(botsInstalled(root))
    assert.equal(fs.readFileSync(path.join(root, RELEASE_FILE), 'utf8'), 'engine-test\n')
    assert.equal(outdated(root, pin), false)
    // Only the files Frag16 Server needs come out of the CS module download.
    assert.ok(!fs.existsSync(path.join(root, 'cstrike/dlls/other.txt')))
    assert.match(lines.at(-1) ?? '', /YaPB/)

    t.mock.restoreAll()
    const bare = path.join(folder, 'bare')
    fs.mkdirSync(path.join(folder, 'old'))
    const old = serve(t, { ...withBots, [client]: pack(path.join(folder, 'old'), client, clientFiles(game)) })
    const errors: string[] = []
    const log = (message: string, level?: string) => {
      if (level === 'error') errors.push(message)
    }
    await install(bare, log, undefined, old.pin)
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
  const { pin, requests } = serve(t, { [client]: pack(folder, client, [...clientFiles(game), 'cstrike/' + botPath]) })
  await installBots(root, () => {}, undefined, pin)
  assert.ok(botsInstalled(root))
  // The engine and game library stay as they were.
  assert.equal(fs.readFileSync(path.join(root, 'cstrike/dlls', game), 'utf8'), 'installed')
  assert.ok(!fs.existsSync(path.join(root, 'cstrike/cl_dlls')))
  assert.equal(requests.length, 1)
  assert.deepEqual(fs.readdirSync(folder).sort(), ['engine', client, client + '-files'].sort())
})

test("only the pinned builds are installed, from Frag16's own release", { skip: !build }, async t => {
  assert.ok(build && botPath)
  const [engine, client, binary, game] = build
  const folder = temp(t)
  const files = {
    [engine]: pack(folder, engine, [binary], engineTop),
    [client]: pack(folder, client, [...clientFiles(game), 'cstrike/' + botPath])
  }
  const { pin, requests } = serve(t, files)
  const root = path.join(folder, 'engine')
  const other = { ...pin, files: { ...pin.files, [engine]: { ...pin.files[engine]!, sha256: '0'.repeat(64) } } }
  await assert.rejects(
    install(root, () => {}, undefined, other),
    /verification failed/
  )
  assert.equal(fs.existsSync(root), false)
  requests.length = 0
  await install(root, () => {}, undefined, pin)
  const release = 'https://github.com/TautvydasDerzinskas/Frag16/releases/download/engine-test/'
  assert.deepEqual(requests, [release + engine, release + client])
})

test('an outdated engine is replaced, and what the server keeps beside it stays', { skip: !build }, async t => {
  assert.ok(build && botPath)
  const [engine, client, binary, game] = build
  const folder = temp(t)
  const root = path.join(folder, 'engine')
  const { pin } = serve(t, {
    [engine]: pack(folder, engine, [binary, 'new-library'], engineTop),
    [client]: pack(folder, client, [...clientFiles(game), 'cstrike/' + botPath])
  })
  assert.equal(outdated(root, pin), false)
  await assert.rejects(
    updateEngine(root, () => {}, undefined, pin),
    /Install the engine first/
  )
  const kept = 'cstrike/addons/amxmodx/data/admins.txt'
  const library = 'cstrike/dlls/' + game
  for (const file of [binary, library, kept]) {
    fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), 'old')
  }
  const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8')
  // An engine from before the pin doesn't name its release.
  assert.equal(outdated(root, pin), true)

  // A download that isn't the pinned one changes nothing.
  const wrong = { ...pin, files: { ...pin.files, [client]: { ...pin.files[client]!, sha256: '0'.repeat(64) } } }
  await assert.rejects(
    updateEngine(root, () => {}, undefined, wrong),
    /verification failed/
  )
  assert.equal(read(binary), 'old')
  assert.equal(outdated(root, pin), true)

  await updateEngine(root, () => {}, undefined, pin)
  assert.equal(read(binary), binary)
  assert.equal(read(library), library)
  assert.equal(read('new-library'), 'new-library')
  assert.equal(read(kept), 'old')
  assert.ok(botsInstalled(root))
  assert.equal(outdated(root, pin), false)
  assert.equal(outdated(root, { ...pin, release: 'engine-later' }), true)
  assert.deepEqual(
    fs.readdirSync(folder).filter(name => name.startsWith('engine-')),
    []
  )
})

test('the pin names a build for every system Frag16 Server runs on', () => {
  assert.match(ENGINE_PIN.release, /^engine-\d{4}-\d\d-\d\d$/)
  for (const commit of [ENGINE_PIN.engine, ENGINE_PIN.client]) assert.match(commit, /^[0-9a-f]{40}$/)
  const names = Object.values(builds).flatMap(([engine, client]) => [engine, client])
  assert.deepEqual(Object.keys(ENGINE_PIN.files).sort(), names.sort())
  for (const { size, sha256 } of Object.values(ENGINE_PIN.files)) {
    assert.ok(size > 1e6)
    assert.match(sha256, /^[0-9a-f]{64}$/)
  }
})

test('a new pin replaces the old one in its file and leaves the rest', () => {
  const pin: EnginePin = {
    release: 'engine-2027-01-20',
    engine: 'a'.repeat(40),
    client: 'b'.repeat(40),
    files: { 'one.zip': { size: 5, sha256: 'c'.repeat(64) } }
  }
  const text = withPin("// Why.\nexport const ENGINE_PIN: EnginePin = { release: 'old' }\n", pin)
  assert.ok(text.startsWith('// Why.\nexport const ENGINE_PIN: EnginePin = {\n'))
  assert.ok(!text.includes("'old'"))
  assert.match(text, /release: 'engine-2027-01-20'/)
  assert.match(text, /'one\.zip': \{\n {6}size: 5,\n {6}sha256: 'c{64}'/)
  assert.throws(() => withPin('nothing here', pin), /no ENGINE_PIN/)
})

test('CI requires a complete cached engine with its original stamp', { skip: !build }, t => {
  assert.ok(build && botPath)
  const root = temp(t)
  assert.throws(() => checkEngine(root), /not complete/)
  const [, , binary, library] = build
  fs.mkdirSync(path.join(root, 'cstrike', 'dlls'), { recursive: true })
  fs.writeFileSync(path.join(root, binary), 'engine')
  fs.writeFileSync(path.join(root, 'cstrike', 'dlls', library), 'game')
  fs.writeFileSync(path.join(root, STAMP), engineDigest(root))
  assert.throws(() => checkEngine(root), /not complete/)
  fs.writeFileSync(path.join(root, 'cstrike', botPath), 'bots')
  fs.writeFileSync(path.join(root, STAMP), engineDigest(root) + '\n')
  checkEngine(root)
  fs.writeFileSync(path.join(root, binary), 'changed')
  assert.throws(() => checkEngine(root), /installation stamp/)
})
