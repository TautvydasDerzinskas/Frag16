import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ago,
  bellLabel,
  cardView,
  cellView,
  dateLabel,
  DOCKER_UPDATE,
  howTo,
  newLabel,
  releaseTag,
  sortedNotes
} from '../src/renderer/updates-view.ts'
import type { Release } from '../../../packages/protocol/src/releases.ts'
import type { Updates } from '../src/shared/types.ts'

const REPO = 'https://github.com/TautvydasDerzinskas/Frag16'
const NOW = Date.UTC(2026, 11, 13, 12)

const release = (version: string): Release => ({
  version,
  publishedAt: Date.UTC(2026, 11, 13),
  url: `${REPO}/releases/tag/v${version}`,
  title: null,
  notes: [],
  assets: []
})

const updates = (more: Partial<Updates> = {}): Updates => ({
  running: '0.3.1',
  install: 'desktop',
  status: 'current',
  latest: '0.3.1',
  behind: 0,
  checkedAt: NOW - 2 * 60_000,
  download: null,
  releases: [],
  unread: 0,
  ...more
})

test('how long ago, in words', () => {
  assert.equal(ago(NOW - 30_000, NOW), 'just now')
  assert.equal(ago(NOW + 5_000, NOW), 'just now', "a clock that's a little behind")
  assert.equal(ago(NOW - 60_000, NOW), 'a minute ago')
  assert.equal(ago(NOW - 2 * 60_000, NOW), '2 minutes ago')
  assert.equal(ago(NOW - 60 * 60_000, NOW), 'an hour ago')
  assert.equal(ago(NOW - 6 * 60 * 60_000, NOW), '6 hours ago')
  assert.equal(ago(NOW - 24 * 60 * 60_000, NOW), 'a day ago')
  assert.equal(ago(NOW - 3 * 24 * 60 * 60_000, NOW), '3 days ago')
  assert.equal(dateLabel(Date.UTC(2026, 11, 13, 23, 30)), '13 Dec 2026')
})

test("the status bar's cell in each state", () => {
  assert.deepEqual(cellView(updates({ status: 'checking' })), { text: 'Checking for updates…', tone: 'busy' })
  assert.deepEqual(cellView(updates()), { text: 'Frag16 0.3.1 · Up to date', tone: 'good' })
  assert.deepEqual(cellView(updates({ status: 'available', latest: '0.5.0' })), {
    text: '0.5.0 is out · Update',
    tone: 'warn'
  })
  assert.deepEqual(cellView(updates({ status: 'unreachable' })), { text: "Frag16 0.3.1 · Couldn't check", tone: 'dim' })
  assert.deepEqual(cellView(updates({ status: 'development', running: 'dev' })), {
    text: 'Frag16 dev · Local build',
    tone: 'dim'
  })
  assert.equal(bellLabel(0), "Updates and what's new")
  assert.equal(bellLabel(2), "Updates and what's new, 2 new")
})

test('the card says what the check found, and never calls no answer an error', () => {
  assert.deepEqual(cardView(updates({ status: 'checking' }), NOW), {
    tone: 'busy',
    title: 'Checking for updates…',
    text: 'Asking GitHub for the newest release.',
    last: null
  })
  assert.equal(cardView(updates(), NOW).text, '0.3.1 is the newest release. Checked 2 minutes ago.')
  assert.equal(cardView(updates({ checkedAt: null }), NOW).text, '0.3.1 is the newest release.')
  const available = cardView(updates({ status: 'available', latest: '0.5.0', behind: 2 }), NOW)
  assert.equal(available.title, '0.5.0 is out')
  assert.equal(available.text, 'Two releases newer than 0.3.1, the one this server runs.')
  assert.equal(
    cardView(updates({ status: 'available', latest: '0.3.2', behind: 1 }), NOW).text,
    'One release newer than 0.3.1, the one this server runs.'
  )
  assert.match(cardView(updates({ status: 'available', latest: '1.0.0', behind: 12 }), NOW).text, /^12 releases/)
  const unreachable = cardView(updates({ status: 'unreachable', checkedAt: NOW - 3 * 86_400_000 }), NOW)
  assert.equal(unreachable.tone, 'dim')
  assert.match(unreachable.text, /can't reach GitHub/)
  assert.equal(unreachable.last, 'Last checked 3 days ago')
  assert.equal(cardView(updates({ status: 'unreachable', checkedAt: null }), NOW).last, 'Not checked yet')
  assert.equal(
    cardView(updates({ status: 'development', running: 'dev', latest: '0.5.0' }), NOW).text,
    "This build (dev) isn't a release, so there's no version to compare. The newest release is 0.5.0."
  )
})

test('Docker updates with its commands', () => {
  const how = howTo(updates({ status: 'available', latest: '0.5.0', install: 'docker' }))
  assert.equal(how?.install, 'docker')
  assert.equal(how?.install === 'docker' && how.command, DOCKER_UPDATE)
  assert.equal(DOCKER_UPDATE, 'docker compose pull && docker compose up -d')
  assert.match(how?.install === 'docker' ? how.note : '', /docker run.*ghcr\.io\/tautvydasderzinskas\/frag16-server/)
  assert.equal(howTo(updates({ install: 'docker' })), null, 'nothing to do when up to date')
})

test("the desktop app updates with this system's installer, or the release's page", () => {
  const installer = `${REPO}/releases/download/v0.5.0/frag16-server-macos-arm64.dmg`
  const mac = howTo(updates({ status: 'available', latest: '0.5.0', download: { url: installer, system: 'macOS' } }))
  assert.equal(mac?.install === 'desktop' && mac.label, 'Download 0.5.0 for macOS')
  assert.equal(mac?.install === 'desktop' && mac.url, installer)
  assert.match(mac?.install === 'desktop' ? mac.steps : '', /Applications.*right-click it and choose Open/)
  for (const [system, words] of [
    ['Windows', /run the installer/],
    ['Linux', /AppImage.*chmod \+x/]
  ] as const) {
    const how = howTo(updates({ status: 'available', latest: '0.5.0', download: { url: installer, system } }))
    assert.match(how?.install === 'desktop' ? how.steps : '', words)
  }
  const page = `${REPO}/releases/tag/v0.5.0`
  const other = howTo(updates({ status: 'available', latest: '0.5.0', download: { url: page, system: null } }))
  assert.equal(other?.install === 'desktop' && other.label, 'Get 0.5.0 on GitHub')
  assert.equal(other?.install === 'desktop' && other.url, page)
})

test('a release is marked new, new and not installed yet, or as the one this server runs', () => {
  const fresh = new Set(['0.5.0', '0.4.0'])
  assert.deepEqual(releaseTag({ release: release('0.5.0'), installed: false, unseen: false }, '0.3.1', fresh), {
    kind: 'update',
    text: 'UPDATE TO GET IT'
  })
  assert.deepEqual(releaseTag({ release: release('0.4.0'), installed: true, unseen: false }, '0.4.0', fresh), {
    kind: 'new',
    text: 'NEW'
  })
  assert.deepEqual(releaseTag({ release: release('0.3.1'), installed: true, unseen: false }, 'v0.3.1', fresh), {
    kind: 'yours',
    text: 'YOURS'
  })
  assert.equal(releaseTag({ release: release('0.3.0'), installed: true, unseen: false }, '0.3.1', fresh), null)
  assert.equal(newLabel(0), 'Nothing new')
  assert.equal(newLabel(2), '2 new')
})

test('breaking changes come first, then features, speed-ups, fixes and reverts', () => {
  const note = (kind: 'breaking' | 'feature' | 'performance' | 'fix' | 'revert', text: string) => ({
    kind,
    scope: null,
    text,
    url: null
  })
  const sorted = sortedNotes([
    note('fix', 'a'),
    note('feature', 'b'),
    note('revert', 'c'),
    note('breaking', 'd'),
    note('fix', 'e'),
    note('performance', 'f')
  ])
  assert.deepEqual(
    sorted.map(({ text }) => text),
    ['d', 'b', 'f', 'a', 'e', 'c']
  )
})
