// Our copies of the code native/build.py builds from: made by scripts/pin-sources.ts, pinned in native/sources.json and
// fetched by native/downloads.py.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'
import { pythonCommand } from '../scripts/build-amxx.ts'
import { pinned } from '../scripts/pinned.ts'
import { archive, archiveName, PINS_FILE, type Source, type SourcePins } from '../scripts/pin-sources.ts'

const NATIVE = path.dirname(PINS_FILE)
const pins = JSON.parse(fs.readFileSync(PINS_FILE, 'utf8')) as SourcePins

function temporary(t: TestContext): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-sources-test-'))
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  return folder
}

const python = (code: string, ...args: string[]) =>
  spawnSync(pythonCommand(), ['-B', '-c', code, ...args], { cwd: NATIVE, encoding: 'utf8' })

test('every source is pinned by its revision and SHA-256', () => {
  assert.match(pins.release, /^plugin-sources-\d{4}-\d\d-\d\d$/)
  for (const { folder, revision, sha256 } of pins.sources) {
    assert.match(revision, /^[0-9a-f]{40}$/, folder)
    assert.match(sha256, /^[0-9a-f]{64}$/, folder)
  }
})

test('the build looks for each archive by the name it was published with', () => {
  const { stdout, stderr } = python(
    'import build, json; print(json.dumps([build.archive_name(s) for s in build.SOURCES.values()]))'
  )
  assert.deepEqual(JSON.parse(stdout || 'null'), pins.sources.map(archiveName), stderr)
})

test('the build fetches code only from our copies', () => {
  for (const name of ['build.py', 'zombie.py', 'downloads.py']) {
    const code = fs.readFileSync(path.join(NATIVE, name), 'utf8')
    assert.doesNotMatch(code, /'fetch'|'clone'/, `${name} gets nothing with Git`)
    for (const [url] of code.matchAll(/https?:\/\/[^'"\s]+/g))
      assert.match(
        url,
        /^https:\/\/(github\.com\/TautvydasDerzinskas|downloads\.frag16\.com)\//,
        `${name} fetches ${url}`
      )
  }
})

// Git set to core.autocrlf=true, as it is on Windows, converts the files it archives to CRLF. The patches change
// upstream's files as they were committed, so they would not apply to those.
test('an archive holds only the paths kept, by their place in the build, as they were committed', t => {
  const work = temporary(t)
  const repo = path.join(work, 'repo')
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', repo, '-c', 'core.autocrlf=false', '-c', 'core.hooksPath=', ...args], {
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'test',
        GIT_COMMITTER_EMAIL: 'test@example.com'
      }
    }).trim()
  for (const file of ['mod/main.sma', 'mod/web/icon.gif', 'other.txt']) {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
    fs.writeFileSync(path.join(repo, file), 'one\ntwo\n')
  }
  git('init', '-q')
  git('add', '.')
  git('commit', '-q', '--no-gpg-sign', '-m', 'test: files')
  git('config', 'core.autocrlf', 'true')
  const revision = git('rev-parse', 'HEAD')
  const files = (source: Omit<Source, 'project' | 'revision' | 'sha256'>) => {
    const full = { ...source, project: 'someone/mod', revision, sha256: '' }
    const file = archive(repo, full, work)
    const first = pinned(file)
    assert.deepEqual(pinned(archive(repo, full, work)), first, 'the same archive again')
    execFileSync('tar', ['-xzf', path.basename(file)], { cwd: work })
    const list = execFileSync('tar', ['-tzf', path.basename(file)], { cwd: work, encoding: 'utf8' })
    return list.split(/\r?\n/).filter(name => name && !name.endsWith('/'))
  }
  assert.deepEqual(files({ folder: 'mod', paths: ['mod', ':!mod/web'], prefix: '' }), ['mod/main.sma'])
  assert.deepEqual(files({ folder: 'deps/mod', paths: ['other.txt'] }), ['deps/mod/other.txt'])
  assert.equal(fs.readFileSync(path.join(work, 'deps/mod/other.txt'), 'utf8'), 'one\ntwo\n')
})

test('a download that is not the pinned file is refused and not kept', t => {
  const work = temporary(t)
  const file = path.join(work, 'original')
  const cache = path.join(work, 'cache')
  fs.mkdirSync(cache)
  fs.writeFileSync(file, 'the source')
  const code = 'import downloads, sys; print(downloads.fetch(*sys.argv[1:]))'
  const fetch = (digest: string) => python(code, cache, 'copy', pathToFileURL(file).href, digest)

  const refused = fetch('0'.repeat(64))
  assert.notEqual(refused.status, 0)
  assert.match(refused.stderr, /copy does not match its pinned SHA-256/)
  assert.deepEqual(fs.readdirSync(cache), [])

  const { sha256 } = pinned(file)
  assert.equal(fetch(sha256).status, 0)
  assert.equal(fs.readFileSync(path.join(cache, 'copy'), 'utf8'), 'the source')
  // Kept: the next build needs no download.
  fs.rmSync(file)
  assert.equal(fetch(sha256).status, 0)
})

test('the build takes a source from the backup when GitHub fails or has another file', t => {
  const work = temporary(t)
  for (const folder of ['github/v1', 'backup/v1', 'cache']) fs.mkdirSync(path.join(work, folder), { recursive: true })
  const copy = path.join(work, 'backup/v1/copy')
  fs.writeFileSync(copy, 'the source')
  const { sha256 } = pinned(copy)
  const code = `import downloads, sys
downloads.RELEASES, downloads.BACKUP = sys.argv[1:3]
print(downloads.fetch(sys.argv[3], 'copy', downloads.RELEASES + 'v1/copy', sys.argv[4]))`
  const cache = path.join(work, 'cache')
  const fetch = (digest: string) =>
    python(code, ...['github', 'backup'].map(name => pathToFileURL(path.join(work, name)).href + '/'), cache, digest)

  assert.equal(fetch(sha256).status, 0, 'GitHub has no such file')
  fs.rmSync(path.join(cache, 'copy'))
  fs.writeFileSync(path.join(work, 'github/v1/copy'), 'something else')
  assert.equal(fetch(sha256).status, 0, 'GitHub has another file')
  assert.equal(fs.readFileSync(path.join(cache, 'copy'), 'utf8'), 'the source')
  fs.rmSync(path.join(cache, 'copy'))
  assert.notEqual(fetch('0'.repeat(64)).status, 0)
  assert.deepEqual(fs.readdirSync(cache), [])
})
