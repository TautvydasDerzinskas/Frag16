// The second copy of our downloads: when it is used (src/main/backup.ts), and how it is filled (scripts/backup.ts).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { backUp, engineRelease, packRelease, parseAssets, pinnedReleases, type Steps } from '../scripts/backup.ts'
import { fetchPack } from '../scripts/fetch-maps.ts'
import { downloadFirst } from '../src/main/backup.ts'
import { MAP_PACK } from '../src/main/pack-archive.ts'
import { build, install } from '../src/main/runtime.ts'

const urls = ['https://github.com/a/file', 'https://downloads.frag16.com/a/file']
const check = (data: Buffer) => {
  if (String(data) !== 'right') throw Error('wrong file')
}

/** Answers each request with the next of `answers`. Returns the addresses asked for. */
function serve(t: TestContext, ...answers: (() => Response)[]): string[] {
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    requests.push(String(input))
    const answer = answers[requests.length - 1]
    assert.ok(answer, `no answer for ${String(input)}`)
    return answer()
  })
  return requests
}
const right = () => new Response('right')
const offline = () => {
  throw TypeError('fetch failed')
}

test('the backup is asked only when GitHub fails or has another file', async t => {
  for (const [name, first, count] of [
    ['GitHub has it', right, 1],
    ['a network error', offline, 2],
    ['an HTTP error', () => new Response('', { status: 503 }), 2],
    ['another file', () => new Response('wrong'), 2]
  ] as const)
    await t.test(name, async t => {
      const requests = serve(t, first, right)
      assert.equal(String(await downloadFirst('file', urls, check)), 'right')
      assert.deepEqual(requests, urls.slice(0, count))
    })
})

test('the backup is checked too, and the error says why each address failed', async t => {
  serve(
    t,
    () => new Response('', { status: 503 }),
    () => new Response('wrong')
  )
  await assert.rejects(
    downloadFirst('file', urls, check),
    /Cannot download file \(github\.com: HTTP 503; downloads\.frag16\.com: wrong file\)/
  )
})

test('a cancelled download does not go on to the backup', async t => {
  const cancel = new AbortController()
  const requests = serve(t, () => {
    cancel.abort()
    return offline()
  })
  await assert.rejects(downloadFirst('file', urls, check, cancel.signal))
  assert.equal(requests.length, 1)
})

test('the engine and the map pack each have their place in the backup', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-backup-test-'))
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  const requests = serve(t, offline, offline, offline, offline)
  await assert.rejects(fetchPack(path.join(folder, 'pack')))
  assert.deepEqual(requests, [
    MAP_PACK.url,
    `https://downloads.frag16.com/map-pack-${MAP_PACK.version}/${path.posix.basename(MAP_PACK.url)}`
  ])
  if (!build) return
  const [engine] = build
  const pin = { release: 'engine-test', engine: '', client: '', files: { [engine]: { size: 1, sha256: '' } } }
  await assert.rejects(install(path.join(folder, 'engine'), () => {}, undefined, pin))
  assert.equal(requests[3], `https://downloads.frag16.com/engine-test/${engine}`)
})

/** A release of these files on GitHub, and a bucket that keeps what is uploaded. */
function copies(files: Record<string, string>, bucket: Record<string, string> = {}) {
  const uploads: string[] = []
  const steps: Steps = {
    assets: () =>
      Object.entries(files).map(([name, text]) => ({
        name,
        size: text.length,
        sha256: createHash('sha256').update(text).digest('hex')
      })),
    stored: async url => bucket[url.replace('https://downloads.frag16.com/', '')]?.length ?? null,
    download: (_, name, folder) => fs.writeFileSync(path.join(folder, name), files[name]!),
    upload: (key, file) => {
      uploads.push(key)
      bucket[key] = fs.readFileSync(file, 'utf8')
    }
  }
  return { steps, uploads, bucket }
}

test('only the files the bucket lacks are uploaded, and a dry run uploads none', async () => {
  const { steps, uploads, bucket } = copies({ one: 'first', two: 'second' }, { 'engine-test/one': 'first' })
  assert.deepEqual(await backUp(engineRelease('engine-test'), true, steps), ['two'])
  assert.deepEqual(uploads, [])
  assert.deepEqual(await backUp(engineRelease('engine-test'), false, steps), ['two'])
  assert.deepEqual(uploads, ['engine-test/two'])
  assert.equal(bucket['engine-test/two'], 'second')
  assert.deepEqual(await backUp(engineRelease('engine-test'), false, steps), [])
})

// The bucket is locked: a wrong file there would stay.
test('a damaged download is not uploaded, and a file of another size is reported', async () => {
  const damaged = copies({ one: 'first' })
  damaged.steps.download = (_, name, folder) => fs.writeFileSync(path.join(folder, name), 'other')
  await assert.rejects(backUp(packRelease('1.0.0'), false, damaged.steps), /does not match its SHA-256/)
  assert.deepEqual(damaged.uploads, [])
  const other = copies({ one: 'first' }, { 'map-pack-1.0.0/one': 'longer than first' })
  await assert.rejects(backUp(packRelease('1.0.0'), false, other.steps), /17 bytes, not the 5/)
})

test('the backup holds the Zombie Plague release the build downloads', () => {
  const code = fs.readFileSync(path.join(import.meta.dirname, '../native/zombie.py'), 'utf8')
  const tag = /^RELEASE = downloads\.RELEASES \+ '(.+)\/'$/m.exec(code)?.[1]
  assert.ok(tag, 'zombie.py names its release')
  assert.ok(pinnedReleases().some(({ folder }) => folder === tag))
})

test('a release file without a SHA-256 is refused', () => {
  const json = (digest: string | null) => JSON.stringify({ assets: [{ name: 'one', size: 5, digest }] })
  assert.deepEqual(parseAssets(json('sha256:abc')), [{ name: 'one', size: 5, sha256: 'abc' }])
  assert.throws(() => parseAssets(json(null)), /no SHA-256 for one/)
})
