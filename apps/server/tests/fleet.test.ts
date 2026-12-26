import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { supported } from '../src/games/cs16/amxx.ts'
import { defaults } from '../src/main/config.ts'
import {
  createFleet,
  editedSettings,
  type FleetOptions,
  freeId,
  LIST_FILE,
  MAX_SERVERS,
  newSettings,
  parseDraft,
  parseList,
  parseRunning,
  serverPaths
} from '../src/main/fleet.ts'
import { createGameData } from '../src/main/game-data.ts'
import { driverOf } from '../src/main/games.ts'
import type { downloadGame } from '../src/games/cs16/steam.ts'
import type { Fleet, FleetServer, Progress, ServerStatus } from '../src/shared/types.ts'

const temp = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `frag16-${name}-`))

/** Puts Valve's files where the servers look for them, as a finished download would. */
function gameFiles(folder: string): void {
  for (const file of ['valve/gfx.wad', 'cstrike/liblist.gam']) {
    fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true })
    fs.writeFileSync(path.join(folder, file), '')
  }
}

/** A fleet on a fresh volume, as the Docker image makes it, without AMX Mod X's bundle. */
function fleet(extra: Partial<FleetOptions> = {}) {
  const data = temp('volume')
  const game = path.join(data, 'game')
  const instance = createFleet({
    data,
    folder: () => game,
    webPort: 8080,
    host: { bundle: null, hasTray: false, fixed: { lan: true, listed: false }, install: 'docker' },
    ...extra
  })
  return { data, game, fleet: instance }
}

const draft = { name: 'Frag16 Zombie', mode: 'classic', port: 27016, slots: 24, from: null } as const
const add = (instance: ReturnType<typeof createFleet>, input: object) =>
  instance.handlers.addServer(input) as Promise<Fleet>

test('server 1 keeps the paths a single server had; each added one gets a folder of its own', () => {
  // Built with this system's separator, as the paths are, so the test reads the same on Windows.
  const at = (...parts: string[]) => path.join('/data', ...parts)
  assert.deepEqual(serverPaths('/data', 1), { root: at('engine-v1'), file: at('server.json') })
  assert.deepEqual(serverPaths('/data', 3), {
    dir: at('servers', '3'),
    root: at('servers', '3', 'engine-v1'),
    file: at('servers', '3', 'server.json')
  })
})

test('the list of servers keeps whole ids from 1 to 8, each once, and falls back to server 1 alone', () => {
  assert.deepEqual(parseList({ servers: [1, 3, 2] }), [1, 3, 2])
  assert.deepEqual(parseList({ servers: [2, 2, 0, 9, 1.5, '4', 5] }), [2, 5])
  for (const broken of [null, {}, { servers: [] }, { servers: 'all' }, []]) assert.deepEqual(parseList(broken), [1])
  assert.deepEqual(parseRunning({ servers: [1, 3, 2], running: [2, 9, '1', 3, 2] }, [1, 3, 2]), [3, 2])
  for (const none of [null, { servers: [1] }, { running: 'all' }]) assert.deepEqual(parseRunning(none, [1]), [])
  assert.equal(freeId([1, 2, 4]), 3)
  assert.equal(freeId([2]), 1)
})

test('a draft from the page needs a name, a mode, a port and players; the settings check the rest', () => {
  assert.deepEqual(parseDraft({ ...draft, extra: true }), {
    name: 'Frag16 Zombie',
    mode: 'classic',
    port: 27016,
    slots: 24
  })
  assert.throws(() => parseDraft({ ...draft, mode: 'deathmatch' }), /game mode/)
  assert.throws(() => parseDraft({ ...draft, port: '27016' }), /port/)
  assert.throws(() => parseDraft(undefined), /name/)
})

test("a new server starts from the defaults or another's rules, bots and maps, with the mode chosen", () => {
  const base = {
    ...defaults(),
    rules: { ...defaults().rules, friendlyFire: true },
    rotate: true,
    pool: [
      { map: 'de_nuke', minutes: 10 },
      { map: 'cs_office', minutes: 15 }
    ],
    amxx: { enabled: true, plugins: ['ultimate_sounds', 'war3ft'], options: {} }
  }
  const settings = newSettings(base, { name: 'Copy', mode: 'zombie', port: 27017, slots: 10 })
  assert.equal(settings.name, 'Copy')
  assert.equal(settings.port, 27017)
  assert.equal(settings.rules.friendlyFire, true)
  assert.deepEqual(settings.pool, base.pool)
  assert.ok(settings.amxx.plugins.includes('zombie_plague'))
  assert.ok(!settings.amxx.plugins.includes('war3ft'), 'one game mode at a time')
  // Made from the defaults, a Zombie server starts on Zombie Plague's maps; from another server, on what fits of its.
  const zombie = newSettings(defaults('zombie'), { name: 'Zombies', mode: 'zombie', port: 27017, slots: 10 })
  if (supported) assert.equal(zombie.map, 'zm_dust2')
  assert.throws(() => newSettings(defaults(), { name: '-bad', mode: 'classic', port: 27017, slots: 10 }), /name/)
  const edited = editedSettings(base, { name: 'Renamed', mode: 'classic', port: 27020, slots: 12 })
  assert.deepEqual({ ...edited, name: base.name, port: base.port, slots: base.slots, amxx: base.amxx }, base)
  assert.deepEqual(edited.amxx.plugins, ['ultimate_sounds'])
})

test('a fresh volume has server 1 where a single server always was, and room for seven more', async () => {
  const { data, fleet: instance } = fleet()
  try {
    const view = instance.view()
    assert.deepEqual(
      view.servers.map(({ id, port, status }) => ({ id, port, status })),
      [{ id: 1, port: 27015, status: 'Offline' }]
    )
    assert.equal(view.max, MAX_SERVERS)
    assert.equal(view.nextPort, 27016)
    assert.equal(view.webPort, 8080)
    assert.equal(fs.existsSync(path.join(data, 'servers')), false, 'nothing moves')
  } finally {
    await instance.close()
  }
})

test('an added server gets its own folder and settings, and is on the list after a restart', async () => {
  const { data, fleet: instance } = fleet()
  const seeded: string[] = []
  await instance.close()
  const reopened = createFleet({
    data,
    folder: () => path.join(data, 'game'),
    webPort: 8080,
    host: { bundle: null, hasTray: false },
    seed: root => seeded.push(root)
  })
  try {
    const view = await add(reopened, draft)
    assert.deepEqual(
      view.servers.map(({ id, name, port, slots }) => ({ id, name, port, slots })),
      [
        { id: 1, name: defaults().name, port: 27015, slots: 22 },
        { id: 2, name: 'Frag16 Zombie', port: 27016, slots: 24 }
      ]
    )
    assert.equal(view.nextPort, 27017)
    assert.deepEqual(seeded, [path.join(data, 'engine-v1'), path.join(data, 'servers/2/engine-v1')])
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, LIST_FILE), 'utf8')), { servers: [1, 2], running: [] })
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'servers/2/server.json'), 'utf8')).name, 'Frag16 Zombie')
  } finally {
    await reopened.close()
  }
  const again = createFleet({
    data,
    folder: () => path.join(data, 'game'),
    webPort: 8080,
    host: { bundle: null, hasTray: false }
  })
  try {
    assert.deepEqual(
      again.view().servers.map(server => server.name),
      [defaults().name, 'Frag16 Zombie']
    )
  } finally {
    await again.close()
  }
})

test('the servers running when the container stops start again with it, and only those', async () => {
  const { data, game, fleet: instance } = fleet()
  const saved = () => JSON.parse(fs.readFileSync(path.join(data, LIST_FILE), 'utf8')).running
  await add(instance, draft)
  await add(instance, { ...draft, port: 27017 })
  const [first, second, third] = [1, 2, 3].map(id => instance.get(id)!.server)
  // Running in any form counts, and is saved as it changes, so a container killed without warning has it too.
  first!.update('Starting')
  assert.deepEqual(saved(), [1])
  first!.update('Online', { map: 'de_dust2' })
  second!.update('Starting')
  second!.update('Stopping')
  second!.update('Offline')
  third!.update('Starting')
  third!.fail('Server exited (SIGSEGV).')
  assert.deepEqual(saved(), [1])
  // Servers the container stops as it closes stay on the list to start again.
  const closed = instance.close()
  first!.update('Stopping')
  first!.update('Offline')
  await closed
  assert.deepEqual(saved(), [1])

  const reopened = createFleet({
    data,
    folder: () => game,
    webPort: 8080,
    host: { bundle: null, hasTray: false, fixed: { lan: true, listed: false }, install: 'docker' }
  })
  const states: ServerStatus[] = []
  reopened.get(1)!.server.on('state', ({ status }: { status: ServerStatus }) => states.push(status))
  try {
    await reopened.resume()
    // It starts again, and without game data here it fails, so the next start leaves it off.
    assert.deepEqual(states, ['Starting', 'Failed'])
    assert.match(
      reopened
        .get(1)!
        .server.logs.map(entry => entry.message)
        .join('\n'),
      /Starting again: it was running when Frag16 Server stopped\.\n[^]*Missing valve\/gfx\.wad/
    )
    assert.equal(reopened.get(2)!.server.state.status, 'Offline')
    assert.equal(reopened.get(3)!.server.state.status, 'Offline')
    assert.deepEqual(saved(), [])
  } finally {
    await reopened.close()
  }
})

test("a server can't take a port another has, the page's port or one out of range, and nothing is left behind", async () => {
  const { data, fleet: instance } = fleet()
  try {
    await assert.rejects(add(instance, { ...draft, port: 27015 }), /My CS 1.6 Server uses 27015\./)
    await assert.rejects(add(instance, { ...draft, port: 8080 }), /this page's own port/)
    await assert.rejects(add(instance, { ...draft, port: 80 }), /1024 to 65535/)
    await assert.rejects(add(instance, { ...draft, name: ' -bad' }), /name/)
    assert.equal(fs.existsSync(path.join(data, 'servers')), false)
    assert.equal(instance.view().servers.length, 1)
  } finally {
    await instance.close()
  }
})

test("a game mode needs its plugin in the image's AMX Mod X", async () => {
  const { fleet: instance } = fleet()
  try {
    await assert.rejects(add(instance, { ...draft, mode: 'war3' }), /Warcraft 3 Frozen Throne is not in this build/)
  } finally {
    await instance.close()
  }
})

test("a new server can start from another server's rules, bots and maps", async () => {
  const data = temp('volume')
  const saved = { ...defaults(), rules: { ...defaults().rules, friendlyFire: true, startMoney: 4000 } }
  fs.writeFileSync(path.join(data, 'server.json'), JSON.stringify(saved))
  const instance = createFleet({
    data,
    folder: () => path.join(data, 'game'),
    webPort: 8080,
    host: { bundle: null, hasTray: false }
  })
  try {
    await add(instance, { ...draft, from: 1 })
    const copy = instance.get(2)!.settings()
    assert.equal(copy.rules.friendlyFire, true)
    assert.equal(copy.rules.startMoney, 4000)
    await assert.rejects(add(instance, { ...draft, port: 27017, from: 7 }), /gone/)
  } finally {
    await instance.close()
  }
})

test('one container runs eight servers at most', async () => {
  const { fleet: instance } = fleet()
  try {
    for (let port = 27016; port < 27016 + MAX_SERVERS - 1; port++)
      await add(instance, { ...draft, name: `Server ${port}`, port })
    assert.equal(instance.view().servers.length, MAX_SERVERS)
    assert.equal(instance.view().nextPort, 27024)
    await assert.rejects(add(instance, { ...draft, port: 27030 }), /8 servers at most/)
  } finally {
    await instance.close()
  }
})

test('a deleted server takes its folder with it, and the last one stays', async () => {
  const detached: number[] = []
  const { data, fleet: instance } = fleet({ detach: id => detached.push(id) })
  try {
    await assert.rejects(Promise.resolve(instance.handlers.removeServer(1)), /at least one server/)
    await add(instance, draft)
    const view = (await instance.handlers.removeServer(2)) as Fleet
    assert.deepEqual(
      view.servers.map(server => server.id),
      [1]
    )
    assert.deepEqual(detached, [2])
    assert.equal(fs.existsSync(path.join(data, 'servers/2')), false)
    assert.equal(instance.get(2), undefined)
    await assert.rejects(
      Promise.resolve().then(() => instance.handlers.startServer(2)),
      /gone/
    )
    await add(instance, draft)
    await instance.handlers.removeServer(1)
    assert.equal(fs.existsSync(path.join(data, 'server.json')), false, "server 1's files go from where they were")
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, LIST_FILE), 'utf8')), { servers: [2], running: [] })
  } finally {
    await instance.close()
  }
})

test("a server's own Settings can't take another server's port", async () => {
  const { fleet: instance } = fleet()
  try {
    await add(instance, draft)
    const second = instance.get(2)!
    await assert.rejects(
      Promise.resolve().then(() => second.handlers.save({ ...second.settings(), port: 27015 })),
      /My CS 1.6 Server uses 27015\./
    )
    await assert.rejects(
      Promise.resolve(instance.handlers.editServer({ ...draft, id: 2, port: 8080 })),
      /this page's own port/
    )
  } finally {
    await instance.close()
  }
})

test("the list page hears when a server's state changes, and the whole list when one is added", async () => {
  const { fleet: instance } = fleet()
  const heard: { servers: FleetServer[][]; refresh: Fleet[] } = { servers: [], refresh: [] }
  instance.events.on('servers', (servers: FleetServer[]) => heard.servers.push(servers))
  instance.events.on('refresh', (view: Fleet) => heard.refresh.push(view))
  try {
    instance.get(1)!.server.update('Starting')
    assert.equal(heard.servers.at(-1)?.[0]?.status, 'Starting')
    await add(instance, draft)
    assert.equal(heard.refresh.at(-1)?.servers.length, 2)
  } finally {
    await instance.close()
  }
})

test('the game data downloads once for every server, and no server starts while it does', async () => {
  let runs = 0
  let finish = () => {}
  const download: typeof downloadGame = async (_steam, folder, log, _signal, progress) => {
    runs++
    log('Downloading Half-Life and Counter-Strike from Steam.')
    progress({ stage: 'downloading', done: 1, total: 2 })
    await new Promise<void>(resolve => (finish = resolve))
    gameFiles(folder)
    progress(null)
  }
  const { fleet: instance } = fleet({ steam: ['steamcmd'], download })
  try {
    await add(instance, draft)
    const seen: (Progress | null)[] = []
    instance.get(2)!.server.on('progress', (value: Progress | null) => seen.push(value))
    const fromList = Promise.resolve(instance.handlers.downloadGame('cs16'))
    const fromServer = Promise.resolve(instance.get(2)!.handlers.downloadGame(undefined))
    assert.equal(instance.view().gameData.cs16.downloading, true)
    assert.equal(instance.get(2)!.snapshot().gameData.downloading, true)
    await assert.rejects(
      Promise.resolve().then(() => instance.get(1)!.handlers.start(undefined)),
      /Wait/
    )
    finish()
    await Promise.all([fromList, fromServer])
    assert.equal(runs, 1)
    assert.deepEqual(seen, [{ stage: 'downloading', done: 1, total: 2 }, null])
    assert.equal(instance.view().gameData.cs16.found, true)
    assert.equal(instance.get(2)!.snapshot().gameData.found, true)
    assert.match(
      instance
        .get(1)!
        .server.logs.map(entry => entry.message)
        .join('\n'),
      /from Steam/
    )
  } finally {
    await instance.close()
  }
})

test("each game's files have their folder in the container, which a server's settings never change", async () => {
  const data = temp('volume')
  const folder = (game: string) => path.join(data, 'files', game)
  // A settings file from elsewhere, and a new server copied from it, both read the container's folder.
  fs.writeFileSync(path.join(data, 'server.json'), JSON.stringify({ ...defaults(), folder: '/somewhere/else' }))
  const instance = createFleet({ data, folder, webPort: 8080, host: { bundle: null, hasTray: false } })
  try {
    assert.equal(instance.get(1)!.settings().folder, folder('cs16'))
    await add(instance, { ...draft, from: 1 })
    assert.equal(instance.get(2)!.settings().folder, folder('cs16'))
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'servers/2/server.json'), 'utf8')).folder, folder('cs16'))
    assert.deepEqual(instance.view().gameData, {
      cs16: { found: false, steam: false, downloading: false, folder: folder('cs16') }
    })
    gameFiles(folder('cs16'))
    assert.equal(instance.view().gameData.cs16.found, true)
    assert.equal(instance.get(2)!.snapshot().gameData.found, true)
  } finally {
    await instance.close()
  }
})

test('a download of game files names its game', async () => {
  const { fleet: instance } = fleet({ steam: ['steamcmd'], download: async () => {} })
  try {
    for (const game of [undefined, 'quake', 1]) {
      await assert.rejects(
        Promise.resolve().then(() => instance.handlers.downloadGame(game)),
        /Choose a game/
      )
    }
  } finally {
    await instance.close()
  }
})

test("the shared game data can't download without SteamCMD, and stops its download on close", async () => {
  const folder = temp('game')
  const driver = driverOf('cs16')
  const none = createGameData({ driver, folder, progress: () => {}, changed: () => {} })
  await assert.rejects(
    none.download(() => {}),
    /cannot download game data/
  )
  let aborted = false
  const running = createGameData({
    driver,
    folder,
    steam: ['steamcmd'],
    progress: () => {},
    changed: () => {},
    run: (_steam, _folder, _log, signal) =>
      new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => {
          aborted = true
          reject(Error('Stopped.'))
        })
      )
  })
  const download = running.download(() => {})
  await running.close()
  await assert.rejects(download, /Stopped/)
  assert.equal(aborted, true)
  await assert.rejects(
    running.download(() => {}),
    /stopping/
  )
})

test("the shared game data asks its game's driver whether the files are there and how they download", async () => {
  const folder = temp('game')
  let has = false
  let runs = 0
  const driver = {
    hasData: () => has,
    canDownload: (steam?: readonly string[]) => !steam,
    noDownload: 'This game downloads without Steam only.',
    download: async () => {
      runs++
    }
  }
  const data = createGameData({ driver, folder, progress: () => {}, changed: () => {} })
  assert.equal(data.steam, true, 'this game needs no SteamCMD')
  await data.download(() => {})
  assert.equal(runs, 1)
  has = true
  await data.download(() => {})
  assert.equal(runs, 1, 'files that are there are not downloaded again')
  const withSteam = createGameData({ driver, folder, steam: ['steamcmd'], progress: () => {}, changed: () => {} })
  await assert.rejects(
    withSteam.download(() => {}),
    /without Steam only/
  )
})
