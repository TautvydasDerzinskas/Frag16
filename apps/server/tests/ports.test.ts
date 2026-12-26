import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { modeOf, withMode } from '../src/games/cs16/modes.ts'
import {
  inPublishedRange,
  nextPort,
  portProblem,
  portRuns,
  PUBLISHED_PORTS,
  publishLines
} from '../src/shared/ports.ts'

const others = [
  { name: 'Frag16 Classic', port: 27015 },
  { name: 'Frag16 War3FT', port: 27016 }
]

test("a server's port is a whole number from 1024 to 65535, not the page's, and no other server's", () => {
  assert.match(portProblem(27023, others, 8080) ?? '', /reserved/)
  assert.equal(nextPort([], 8080, 27015, 27015), 27016)
  assert.equal(portProblem(27017, others, 8080), undefined)
  assert.equal(portProblem(27016, others, 8080), 'Frag16 War3FT uses 27016.')
  assert.equal(portProblem(8080, others, 8080), "8080 is this page's own port.")
  for (const port of [80, 1023, 65536, 27015.5, Number.NaN])
    assert.equal(portProblem(port, others, 8080), 'Use a port from 1024 to 65535.')
  assert.equal(portProblem(27015, [], 8080), undefined, 'a server keeps its own port: it is never among the others')
})

test('the next free port is the first from 27015 up that no server and not the page takes', () => {
  assert.equal(nextPort([], 8080), 27015)
  assert.equal(nextPort([27015, 27016], 8080), 27017)
  assert.equal(nextPort([27015, 27017], 8080), 27016, 'a gap left by a deleted server is filled first')
  assert.equal(nextPort([27015], 27016), 27017, "the page's own port is skipped")
  assert.equal(nextPort([65535], 8080, 65535), 1024, 'past the top it looks from the bottom')
})

test('ports to publish go in runs, as Docker writes a range, on UDP and on TCP', () => {
  assert.deepEqual(portRuns([27017, 27015, 27016, 27020]), ['27015-27017', '27020'])
  assert.deepEqual(portRuns([27015, 27015]), ['27015'])
  assert.deepEqual(publishLines([27015, 27016, 27017], 8080), [
    '8080:8080',
    '27015-27017:27015-27017/udp',
    '27023:27023/udp',
    '27023:27023/tcp'
  ])
  assert.deepEqual(publishLines([27015, 27020], 8080), [
    '8080:8080',
    '27015:27015/udp',
    '27020:27020/udp',
    '27023:27023/udp',
    '27023:27023/tcp'
  ])
})

test('the published range holds a port for each server one container runs', () => {
  assert.equal(PUBLISHED_PORTS.last - PUBLISHED_PORTS.first + 1, 8)
  assert.equal(inPublishedRange([27015, 27022]), true)
  assert.equal(inPublishedRange([27015, 27023]), false)
})

test("a server's mode is its game mode plugin, swapped for another's or taken away, the other plugins kept", () => {
  const plugins = ['ultimate_sounds', 'statsx', 'war3ft', 'welcome']
  assert.deepEqual(withMode(plugins, 'zombie'), ['ultimate_sounds', 'statsx', 'welcome', 'zombie_plague'])
  assert.deepEqual(withMode(plugins, 'classic'), ['ultimate_sounds', 'statsx', 'welcome'])
  assert.deepEqual(withMode(plugins, 'war3'), ['ultimate_sounds', 'statsx', 'welcome', 'war3ft'])
  for (const mode of ['classic', 'zombie', 'war3'] as const)
    assert.equal(modeOf({ amxx: { enabled: true, plugins: withMode(plugins, mode), options: {} } }), mode)
})

// Docker passes on only the ports published when a container starts, so the image and every example have to agree.
test('the image exposes, and every Docker example publishes, the game ports for every server', () => {
  const read = (file: string) => fs.readFileSync(path.join(import.meta.dirname, '../../..', file), 'utf8')
  const range = `${PUBLISHED_PORTS.first}-${PUBLISHED_PORTS.last}`
  assert.match(read('apps/server/Dockerfile'), new RegExp('^EXPOSE 8080/tcp 27015-27023/udp 27023/tcp$', 'm'))
  for (const file of ['README.md', 'apps/server/README.md', 'apps/site/src/pages/host.astro']) {
    const text = read(file)
    assert.ok(text.includes(`${range}:${range}/udp`))
    assert.ok(!text.includes(`${range}:${range}/tcp`))
    for (const protocol of ['udp', 'tcp'])
      assert.ok(text.includes(`27023:27023/${protocol}`), `${file} publishes ${range}/${protocol}`)
    assert.doesNotMatch(text, /27015:27015\//, `${file} publishes no single port`)
  }
})
