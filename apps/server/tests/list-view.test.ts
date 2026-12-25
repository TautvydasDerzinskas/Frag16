import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addBlock,
  countLine,
  deleteBlock,
  detail,
  editBlock,
  editLock,
  freeName,
  gameDataView,
  modeName,
  newDraft,
  playersLine,
  playersText,
  portCheck,
  publishNote,
  publishText,
  serverToggle,
  sources
} from '../src/renderer/list/view.ts'
import type { Fleet, FleetServer } from '../src/shared/types.ts'

// The Docker page's list of servers (src/renderer/list/): what it says and allows, without a page.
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
  gameData: { found: true, steam: true, downloading: false },
  mapPack: { version: null, available: null, pending: false, downloading: false },
  folder: '/data/game',
  updates: {} as Fleet['updates'],
  ...extra
})

test('a row says who is on, why a server failed, and that frag16.com lists it', () => {
  const online = server(1, { status: 'Online', players: 14, listed: true })
  assert.deepEqual(playersText(online), { count: '14', of: ' / 22' })
  assert.deepEqual(playersText(server(2)), { count: '–', of: ' / 22' })
  assert.equal(detail(online), 'listed')
  assert.equal(detail(server(3, { status: 'Failed', error: 'Port 27017 is in use.' })), 'Port 27017 is in use.')
  assert.equal(detail(server(4)), undefined)
})

test('the counts add up the servers and the players on those online', () => {
  const servers = [
    server(1, { status: 'Online', players: 14 }),
    server(2, { status: 'Online', players: 9 }),
    server(3, { status: 'Stopping', players: 4 })
  ]
  assert.equal(countLine(fleet(servers)), '3 of 8 servers · 2 online')
  assert.equal(playersLine(servers), '23 players')
  assert.equal(playersLine([server(1, { status: 'Online', players: 1 })]), '1 player')
})

test('Start waits for the game data, and both for a server on its way up or down', () => {
  assert.deepEqual(serverToggle(server(1)), {
    action: 'start',
    label: 'Start',
    disabled: false,
    title: 'Start Server 1'
  })
  assert.equal(serverToggle(server(1, { ready: false })).disabled, true)
  for (const [status, title] of [
    ['Starting', 'Wait for the server to start.'],
    ['Stopping', 'Wait for the server to stop.']
  ] as const)
    assert.deepEqual(serverToggle(server(1, { status })), { action: 'stop', label: 'Stop', disabled: true, title })
  assert.equal(serverToggle(server(1, { status: 'No response' })).disabled, false, 'a hung server can be stopped')
  assert.equal(serverToggle(server(2, { status: 'Online' })).disabled, false)
  assert.equal(serverToggle(server(1, { status: 'Failed' })).action, 'start')
})

test('a server is edited only between starts and stops, and says why it waits', () => {
  for (const status of ['Offline', 'Online', 'Failed'] as const) assert.equal(editBlock({ status }), undefined)
  assert.equal(editBlock({ status: 'Starting' }), 'starting')
  assert.equal(editBlock({ status: 'Stopping' }), 'stopping')
  assert.equal(editBlock({ status: 'No response' }), 'no response')
  assert.equal(editLock(server(1)), undefined)
  assert.match(editLock(server(1, { status: 'Online' })) ?? '', /^Server 1 is running: stop it/)
  assert.equal(editLock(server(1, { status: 'Starting' })), 'Wait for the server to start.')
})

test('a server is deleted only when stopped, and never the last one', () => {
  const two = [server(1), server(2, { status: 'Online' })]
  assert.equal(deleteBlock(two[0]!, two), undefined)
  assert.equal(deleteBlock(two[1]!, two), 'stop it first')
  assert.equal(deleteBlock(two[0]!, [two[0]!]), 'the only one')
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

test('an edited server keeps its own port, and a running one keeps it locked', () => {
  const list = fleet([server(1, { name: 'Classic' }), server(2, { name: 'War3FT' })])
  assert.equal(portCheck(27016, list, list.servers[1]).tone, 'ok', 'its own port is no clash')
  assert.equal(portCheck(27015, list, list.servers[1]).text, 'Classic uses 27015.')
  // The offer leaves out the edited server's own port only while it's someone else's: here 27016 is free for it.
  assert.equal(portCheck(27015, list, list.servers[1]).fix, 27016)
  assert.deepEqual(portCheck(27015, list, { ...list.servers[1]!, status: 'Online' }), {
    tone: 'lock',
    text: 'Stop War3FT to change its port.'
  })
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

test('the game data is here, downloading, or how to get it', () => {
  const found = { found: true, steam: true, downloading: false }
  assert.equal(gameDataView(found, '/data/game', null).tone, 'ok')
  const missing = { ...found, found: false }
  assert.deepEqual(gameDataView(missing, '/data/game', null), {
    tone: 'missing',
    text: 'Not here yet: about 600 MB from Valve, once for every server.',
    download: true
  })
  const progress = { stage: 'downloading', done: 300 * 1024 * 1024, total: 600 * 1024 * 1024 }
  const busy = gameDataView(missing, '/data/game', progress)
  assert.equal(busy.tone, 'busy')
  assert.equal(busy.download, false)
  assert.equal(busy.share, 50)
  assert.equal(gameDataView({ ...missing, downloading: true }, '/data/game', null).text, 'Starting Steam…')
  const noSteam = gameDataView({ ...missing, steam: false }, '/data/game', null)
  assert.equal(noSteam.download, false)
  assert.match(noSteam.text, /at \/data\/game/)
})
