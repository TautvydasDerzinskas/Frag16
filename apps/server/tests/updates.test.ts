import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { createController } from '../src/main/controller.ts'
import { askGitHub, createUpdates, parseStored, RECHECK, type UpdatesHost } from '../src/main/updates.ts'
import type { Updates } from '../src/shared/types.ts'

const REPO = 'https://github.com/TautvydasDerzinskas/Frag16'
const API = 'https://api.github.com/repos/TautvydasDerzinskas/Frag16/releases?per_page=10'

/** A release as GitHub's API lists it. */
const fromGitHub = (version: string) => ({
  tag_name: `v${version}`,
  name: `v${version}`,
  draft: false,
  prerelease: false,
  published_at: '2026-12-13T20:57:21Z',
  html_url: `${REPO}/releases/tag/v${version}`,
  body: `### Bug Fixes\n\n* **play:** a fix in ${version}`,
  assets: [
    {
      name: 'frag16-server-macos-arm64.dmg',
      browser_download_url: `${REPO}/releases/download/v${version}/frag16-server-macos-arm64.dmg`
    }
  ]
})

type Call = { url: string; headers: Record<string, string> }

/** A stand-in for fetch that answers with each response in turn, and notes what it was asked. */
function fakeFetch(...answers: (() => Response)[]) {
  const calls: Call[] = []
  const fetcher = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({ url: String(input), headers: { ...(init?.headers as Record<string, string>) } })
    const answer = answers[Math.min(calls.length, answers.length) - 1]
    if (!answer) throw new Error('no answer')
    return answer()
  }
  return { calls, fetcher }
}

const releases =
  (...versions: string[]) =>
  () =>
    new Response(JSON.stringify(versions.map(fromGitHub)), { status: 200, headers: { etag: `W/"${versions.join()}"` } })
const status = (code: number) => () => new Response(code === 304 ? null : '{}', { status: code })
const offline = () => {
  throw new TypeError('fetch failed')
}

const folders: string[] = []
const folder = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-updates-'))
  folders.push(dir)
  return dir
}
after(() => {
  for (const dir of folders) fs.rmSync(dir, { recursive: true, force: true })
})

test('GitHub is asked for the releases as its API asks, and its answer read', async () => {
  const { calls, fetcher } = fakeFetch(releases('0.3.0', '0.3.1'))
  const answer = await askGitHub(API, { version: '0.3.0', etag: null, fetcher })
  assert.equal(answer.kind, 'releases')
  assert.deepEqual(answer.kind === 'releases' && answer.releases.map(release => release.version), ['0.3.1', '0.3.0'])
  assert.equal(answer.kind === 'releases' && answer.etag, 'W/"0.3.0,0.3.1"')
  assert.equal(calls[0]?.url, API)
  assert.deepEqual(calls[0]?.headers, {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'Frag16-Server/0.3.0'
  })
})

test('asking again with the last tag costs nothing when nothing changed', async () => {
  const { calls, fetcher } = fakeFetch(status(304))
  assert.deepEqual(await askGitHub(API, { version: '0.3.0', etag: 'W/"abc"', fetcher }), { kind: 'unchanged' })
  assert.equal(calls[0]?.headers['If-None-Match'], 'W/"abc"')
})

test('no network, an error, a limit reached or an answer that is not releases is a failed check', async () => {
  const answers = [
    offline,
    status(500),
    status(403),
    () => new Response('not JSON', { status: 200 }),
    () => new Response('{"message":"Not Found"}', { status: 200 }),
    () => new Response('x'.repeat(3 * 1024 * 1024), { status: 200 })
  ]
  for (const answer of answers) {
    const { fetcher } = fakeFetch(answer)
    assert.deepEqual(await askGitHub(API, { version: '0.3.0', etag: null, fetcher }), { kind: 'failed' })
  }
  // GitHub that never answers.
  const silent = (_: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
    })
  assert.deepEqual(await askGitHub(API, { version: '0.3.0', etag: null, fetcher: silent, timeout: 10 }), {
    kind: 'failed'
  })
})

test('updates.json keeps whatever of it is sound', () => {
  assert.deepEqual(parseStored(null), { seen: null, checkedAt: null, etag: null, releases: [] })
  assert.deepEqual(parseStored({ seen: 'v0.3.0', checkedAt: 'yesterday', etag: 7, releases: [{}, 'x'] }), {
    seen: '0.3.0',
    checkedAt: null,
    etag: null,
    releases: []
  })
})

/** The version check in a fresh folder, with GitHub answering as told. */
function updates(more: Partial<UpdatesHost> & { answers?: (() => Response)[] } = {}) {
  const { answers = [], ...rest } = more
  const { calls, fetcher } = fakeFetch(...answers)
  let time = Date.UTC(2026, 11, 13, 12)
  let changes = 0
  const host: UpdatesHost = {
    file: path.join(folder(), 'updates.json'),
    version: '0.3.0',
    install: 'desktop',
    url: API,
    platform: 'darwin',
    arch: 'arm64',
    fetcher,
    now: () => time,
    changed: () => {
      changes++
    },
    ...rest
  }
  return {
    host,
    calls,
    check: createUpdates(host),
    stored: () => JSON.parse(fs.readFileSync(host.file, 'utf8')),
    later: (ms: number) => {
      time += ms
    },
    changes: () => changes
  }
}

test('a new install remembers its own version, so only the releases after it are new', async () => {
  const { check, calls, stored, changes } = updates({ answers: [releases('0.2.0', '0.3.0', '0.3.1', '0.4.0')] })
  assert.equal(stored().seen, '0.3.0')
  assert.equal(check.view().status, 'checking')
  const pending = check.check()
  assert.equal(check.view().status, 'checking')
  const view = await pending
  assert.equal(calls.length, 1)
  assert.equal(changes(), 2, 'once when it starts asking, once with the answer')
  assert.equal(view.status, 'available')
  assert.equal(view.latest, '0.4.0')
  assert.equal(view.behind, 2)
  assert.equal(view.checkedAt, Date.UTC(2026, 11, 13, 12))
  assert.deepEqual(view.download, {
    url: `${REPO}/releases/download/v0.4.0/frag16-server-macos-arm64.dmg`,
    system: 'macOS'
  })
  assert.deepEqual(
    view.releases.map(({ release, installed, unseen }) => [release.version, installed, unseen]),
    [
      ['0.4.0', false, true],
      ['0.3.1', false, true],
      ['0.3.0', true, false],
      ['0.2.0', true, false]
    ]
  )
  assert.equal(view.unread, 2)
  assert.equal(stored().releases.length, 4)
  assert.equal(stored().etag, 'W/"0.2.0,0.3.0,0.3.1,0.4.0"')
})

test('opening What is new marks every release seen, and it stays seen', async () => {
  const { host, check, stored, changes } = updates({ answers: [releases('0.3.0', '0.4.0')] })
  await check.check()
  const before = changes()
  const view = check.seen()
  assert.equal(view.unread, 0)
  assert.ok(view.releases.every(({ unseen }) => !unseen))
  assert.equal(stored().seen, '0.4.0')
  assert.equal(changes(), before + 1)
  check.seen()
  assert.equal(changes(), before + 1, 'nothing more to tell')
  // After a restart, offline.
  const again = createUpdates({ ...host, fetcher: fakeFetch(offline).fetcher })
  assert.equal(again.view().unread, 0)
  assert.equal(again.view().releases.length, 2)
})

test("with no answer it couldn't check, and still shows the notes it read before", async () => {
  const { check, later, calls, stored } = updates({ answers: [releases('0.3.0', '0.4.0'), offline] })
  await check.check()
  later(RECHECK)
  const view = await check.check()
  assert.equal(calls.length, 2)
  assert.equal(view.status, 'unreachable')
  assert.equal(view.behind, 0)
  assert.equal(view.latest, '0.4.0')
  assert.equal(view.checkedAt, Date.UTC(2026, 11, 13, 12), 'when GitHub last answered')
  assert.equal(view.releases.length, 2)
  assert.equal(view.unread, 1)
  assert.equal(stored().releases.length, 2)
})

test('an unchanged answer keeps the releases it has, and asks with their tag', async () => {
  const { check, later, calls } = updates({ answers: [releases('0.3.0', '0.4.0'), status(304)] })
  await check.check()
  later(RECHECK)
  const view = await check.check()
  assert.equal(calls[1]?.headers['If-None-Match'], 'W/"0.3.0,0.4.0"')
  assert.equal(view.status, 'available')
  assert.equal(view.releases.length, 2)
  assert.equal(view.checkedAt, Date.UTC(2026, 11, 13, 12) + RECHECK)
})

test('"Check now" asks GitHub at most once a minute', async () => {
  const { check, later, calls } = updates({ answers: [releases('0.3.0')] })
  assert.equal((await check.check()).status, 'current')
  later(RECHECK - 1)
  assert.equal((await check.check()).status, 'current')
  assert.equal(calls.length, 1)
  later(1)
  await check.check()
  assert.equal(calls.length, 2)
})

test('a local build has no version to compare, and nothing is new to it', async () => {
  const { check, stored } = updates({ version: 'dev', answers: [releases('0.3.0', '0.4.0')] })
  assert.equal(check.view().status, 'development')
  const view = await check.check()
  assert.equal(view.status, 'development')
  assert.equal(view.unread, 0)
  assert.equal(stored().seen, '0.4.0')
})

test('Docker updates its image, so it has no installer to download', async () => {
  const { check } = updates({ install: 'docker', answers: [releases('0.3.0', '0.4.0')] })
  const view = await check.check()
  assert.equal(view.status, 'available')
  assert.equal(view.download, null)
})

test('a desktop system with no installer of its own gets the release page', async () => {
  const { check } = updates({ platform: 'linux', arch: 'arm64', answers: [releases('0.3.0', '0.4.0')] })
  assert.deepEqual((await check.check()).download, { url: `${REPO}/releases/tag/v0.4.0`, system: null })
})

test('with nowhere to ask, nothing is asked', async () => {
  const { check, calls } = updates({ url: undefined, answers: [releases('0.4.0')] })
  assert.equal(check.view().status, 'unreachable')
  check.start()
  const view = await check.check()
  check.stop()
  assert.equal(calls.length, 0)
  assert.equal(view.status, 'unreachable')
})

test('the controller shows the version check, and its window can ask again and mark releases seen', async () => {
  const dir = folder()
  const controller = createController({
    root: path.join(dir, 'engine'),
    file: path.join(dir, 'server.json'),
    bundle: null,
    hasTray: false,
    version: '0.3.0',
    install: 'docker'
  })
  const { updates: shown } = controller.snapshot()
  assert.equal(shown.running, '0.3.0')
  assert.equal(shown.install, 'docker')
  assert.equal(shown.status, 'unreachable')
  const checked = (await controller.handlers.checkUpdates(undefined)) as Updates
  assert.equal(checked.status, 'unreachable')
  const seen = (await controller.handlers.seenUpdates(undefined)) as Updates
  assert.equal(seen.unread, 0)
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'updates.json'), 'utf8')).seen, '0.3.0')
  await controller.close()
})
