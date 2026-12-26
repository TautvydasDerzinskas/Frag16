import assert from 'node:assert/strict'
import test from 'node:test'
import { GAMES } from '../src/shared/games.ts'
import {
  addBlock,
  chosen,
  countLine,
  deleteBlock,
  dockLabel,
  freeName,
  gameDataView,
  modeName,
  neighbour,
  newDraft,
  portCheck,
  publishNote,
  publishText,
  sources
} from '../src/renderer/docker/view.ts'
import type { Fleet, FleetServer } from '../src/shared/types.ts'

// The Docker page's servers (src/renderer/docker/): what it says and allows, without a page.
const server = (id: number, extra: Partial<FleetServer> = {}): FleetServer => ({
  id,
  name: `Server ${id}`,
  game: 'cs16',
  mode: 'classic',
  map: 'de_dust2',
  port: 27014 + id,
  slots: 22,
  status: 'Offline',
  players: 0,
  bots: 0,
  listed: false,
  ready: true,
  ...extra
})

const fleet = (servers: FleetServer[], extra: Partial<Fleet> = {}): Fleet => ({
  servers,
  max: 8,
  webPort: 8080,
  nextPort: 27015 + servers.length,
  gameData: { cs16: { found: true, steam: true, downloading: false, folder: '/data/game' } },
  mapPack: { version: null, available: null, pending: false, downloading: false },
  updates: {} as Fleet['updates'],
  ...extra
})

test('a server in the dock says its state in words, for a screen reader and as its tip', () => {
  assert.equal(dockLabel(server(1, { status: 'Online', players: 14 })), 'Server 1, online, 14 of 22 players')
  assert.equal(dockLabel(server(2)), 'Server 2, offline')
  assert.equal(dockLabel(server(3, { status: 'Failed' })), 'Server 3, failed')
})

test('the arrows go from one server to the next, round the ends', () => {
  const servers = [server(1), server(4), server(2)]
  assert.equal(neighbour(servers, 1, 1), 4)
  assert.equal(neighbour(servers, 2, 1), 1)
  assert.equal(neighbour(servers, 1, -1), 2)
  assert.equal(neighbour([server(1)], 1, 1), undefined, 'nowhere to go')
  assert.equal(neighbour(servers, 9, 1), undefined)
})

test('the page opens on the server its address names, or on the first', () => {
  const servers = [server(1), server(3)]
  assert.equal(chosen(servers, '/servers/3/'), 3)
  assert.equal(chosen(servers, '/control/servers/3/'), 3, 'behind a proxy')
  assert.equal(chosen(servers, '/'), 1)
  assert.equal(chosen(servers, '/servers/7/'), 1, 'a deleted server')
  assert.equal(chosen([], '/'), undefined)
})

test('the count adds up the servers and those online', () => {
  const servers = [server(1, { status: 'Online' }), server(2, { status: 'Online' }), server(3, { status: 'Stopping' })]
  assert.equal(countLine(fleet(servers)), '3 of 8 servers · 2 online')
})

test('a server is deleted only when stopped, and never the last one', () => {
  const two = [server(1), server(2, { status: 'Online' })]
  assert.equal(deleteBlock(two[0]!, two), undefined)
  assert.equal(deleteBlock(two[1]!, two), 'Stop it first.')
  assert.equal(deleteBlock(two[0]!, [two[0]!]), 'The container keeps at least one server.')
})

test('the port check names the server in the way and offers a free port', () => {
  const list = fleet([server(1, { name: 'Classic' }), server(2, { name: 'War3FT' })])
  assert.deepEqual(portCheck(27016, list), { tone: 'bad', text: 'War3FT uses 27016.', fix: 27017 })
  assert.deepEqual(portCheck(8080, list), { tone: 'bad', text: "8080 is this page's own port.", fix: 27017 })
  assert.equal(portCheck(80, list).text, 'Use a port from 1024 to 65535.')
  assert.equal(portCheck(Number.NaN, list).tone, 'bad', 'an empty field')
  assert.deepEqual(portCheck(27017, list), { tone: 'ok', text: 'Free in this container, on UDP.' })
  assert.equal(portCheck(27040, list).tone, 'warn', 'free, but not among the ports the examples publish')
})

test('a new server gets a name of its own, the next free port and the default players', () => {
  const list = fleet([server(1, { name: 'Frag16 Classic' }), server(2, { name: 'Frag16 Classic 2' })])
  assert.equal(freeName('Frag16 Classic', list.servers), 'Frag16 Classic 3')
  assert.equal(modeName('war3', list.servers), 'Frag16 War3FT')
  assert.equal(modeName('gungame', list.servers), 'Frag16 GunGame')
  assert.deepEqual(newDraft(list), { name: 'Frag16 Classic 3', mode: 'classic', port: 27017, slots: 22 })
  const zombie = server(3, { name: 'Zombies', mode: 'zombie', slots: 32 })
  assert.deepEqual(newDraft(fleet([...list.servers, zombie]), zombie), {
    name: 'Zombies 2',
    mode: 'zombie',
    port: 27018,
    slots: 32
  })
})

test('a new server starts from its mode’s defaults or from any server here', () => {
  assert.deepEqual(sources('zombie', [server(1, { name: 'Classic' })]), [
    { value: '', label: "Zombie Plague's defaults" },
    { value: '1', label: "Classic's rules, bots and maps" }
  ])
})

test('the list takes eight servers, and needs a free port for another', () => {
  assert.equal(addBlock(fleet([server(1)])), undefined)
  const eight = Array.from({ length: 8 }, (_, index) => server(index + 1))
  assert.equal(addBlock(fleet(eight)), 'One container runs 8 servers at most.')
  assert.equal(addBlock(fleet([server(1)], { nextPort: null })), 'No port is free.')
})

test('the ports to publish are a compose file’s lines, in runs, on UDP and TCP', () => {
  const list = fleet([server(1), server(2), server(3), server(9, { port: 27030 })])
  assert.equal(
    publishText(list),
    [
      'ports:',
      '  - "8080:8080"',
      '  - "27015-27017:27015-27017/udp"',
      '  - "27030:27030/udp"',
      '  - "27023:27023/udp"',
      '  - "27023:27023/tcp"'
    ].join('\n')
  )
  assert.equal(publishNote(list).tone, 'warn')
  assert.match(publishNote(list).text, /^27030 is outside the examples' 27015–27022: publish it/)
  assert.equal(publishNote(fleet([server(1), server(8)])).tone, 'ok')
})

test("a game's files are here, downloading, or how to get them, in the game's own words", () => {
  const { cs16 } = GAMES
  const found = { found: true, steam: true, downloading: false, folder: '/data/game' }
  assert.deepEqual(gameDataView(cs16, found, null), {
    tone: 'ok',
    text: 'Installed. Every Counter-Strike 1.6 server uses them.',
    download: false
  })
  const missing = { ...found, found: false }
  assert.deepEqual(gameDataView(cs16, missing, null), {
    tone: 'missing',
    text: 'About 600 MB from Valve, downloaded once for every server.',
    download: true
  })
  const progress = { stage: 'downloading', done: 300 * 1024 * 1024, total: 600 * 1024 * 1024 }
  const busy = gameDataView(cs16, { ...missing, downloading: true }, progress)
  assert.equal(busy.tone, 'busy')
  assert.equal(busy.download, false)
  assert.equal(busy.share, 50)
  assert.equal(gameDataView(cs16, { ...missing, downloading: true }, null).text, 'Starting Steam…')
  // The container has one download at a time: its progress is another game's while this one's files don't download.
  assert.equal(gameDataView(cs16, missing, progress).tone, 'missing')
  const noSteam = gameDataView(cs16, { ...missing, steam: false }, null)
  assert.equal(noSteam.download, false)
  assert.equal(noSteam.text, 'Mount a folder that holds valve and cstrike at /data/game, then reload.')
  // Another game says its own.
  const other = {
    name: 'Another Game',
    files: { own: 'its pak files', download: { label: 'Download', text: 'A free download.', starting: 'Starting…' } }
  }
  assert.equal(gameDataView(other, missing, null).text, 'A free download.')
  assert.equal(gameDataView(other, { ...missing, downloading: true }, null).text, 'Starting…')
  assert.match(gameDataView(other, found, null).text, /Every Another Game server/)
})
