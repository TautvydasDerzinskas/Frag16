import assert from 'node:assert/strict'
import dgram from 'node:dgram'
import { once } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  adminsFile,
  applyOffline,
  consoleCommand,
  dataDir,
  type Entry,
  fields,
  formatEntries,
  inviteCode,
  normalCode,
  parseEntries,
  parsePlayers,
  readEntries,
  sha256,
  validateAction,
  view,
  withRoles,
  writeEntries
} from '../src/games/cs16/admins.ts'
import { defaults } from '../src/main/config.ts'
import { changeOf } from '../src/games/cs16/control.ts'
import { createController } from '../src/main/controller.ts'
import { type Run, Server } from '../src/main/server.ts'
import { notes } from '../src/games/cs16/run.ts'

const now = Date.UTC(2026, 11, 13, 12)
const seconds = now / 1000
const hash = (text: string) => sha256(text)

// As the plugin writes them (frag16_admin.sma's save_entries).
const file = `; Frag16 Server's admins, invite codes and bans
"admin" "1" "owner" "key" "${hash('browser')}" "" "0" "Host" "Frag16 Server"
"admin" "2" "moderator" "password" "lan dude" "${hash('hunter2')}" "0" "Lan Dude" "Frag16 Server"
"invite" "3" "admin" "code" "${hash('7K2QX9')}" "" "${seconds + 300}" "" "Frag16 Server"
"invite" "4" "admin" "code" "${hash('OLD123')}" "" "${seconds - 1}" "" "Frag16 Server"
"ban" "5" "" "key" "${hash('griefer')}" "" "${seconds + 3120}" "Griefer42" "Moss"
"ban" "6" "" "name" "guest5944" "" "0" "Guest5944" "The host"
"admin" "7" "" "key" "x" "" "0" "No role" "Frag16 Server"
"admin" "8" "owner" "key"
`

test('the admins file is read as the plugin reads it: quoted fields, comments skipped, the expired and broken left out', () => {
  assert.deepEqual(fields('"a" "b c" d ""'), ['a', 'b c', 'd', ''])
  const entries = parseEntries(file, now)
  assert.deepEqual(
    entries.map(entry => entry.id),
    [1, 2, 3, 5, 6]
  )
  assert.deepEqual(entries[1], {
    type: 'admin',
    id: 2,
    role: 'moderator',
    match: 'password',
    value: 'lan dude',
    secret: hash('hunter2'),
    until: 0,
    name: 'Lan Dude',
    by: 'Frag16 Server'
  })
  // Written back, it reads the same.
  assert.deepEqual(parseEntries(formatEntries(entries), now), entries)
  assert.match(formatEntries(entries), /^; /)
})

test('the Admins section lists admins by role, invites and bans, without the hashes', () => {
  const list = view(parseEntries(file, now))
  assert.deepEqual(list.admins, [
    { id: 1, role: 'owner', name: 'Host', via: 'key', by: 'Frag16 Server' },
    { id: 2, role: 'moderator', name: 'Lan Dude', via: 'password', by: 'Frag16 Server' }
  ])
  assert.deepEqual(list.invites, [{ id: 3, role: 'admin', until: (seconds + 300) * 1000 }])
  assert.deepEqual(list.bans, [
    { id: 5, name: 'Griefer42', until: (seconds + 3120) * 1000, by: 'Moss' },
    { id: 6, name: 'Guest5944', until: 0, by: 'The host' }
  ])
  assert.ok(!JSON.stringify(list).includes(hash('hunter2')))
})

test('invite codes are easy to read out, and kept as the plugin keeps them', () => {
  let n = 0
  const code = inviteCode(max => n++ % max)
  assert.equal(code, 'ABC-DEF')
  assert.match(inviteCode(), /^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/)
  assert.equal(normalCode(' 7k2-qx9 '), '7K2QX9')
  // frag16_admin.inc's oa_code reads "7k2-qx9" the same; check_frag16_admin pins AMX Mod X's SHA-256 to this form.
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})

test('actions from the page are checked before anything reaches the server', () => {
  assert.deepEqual(validateAction({ kind: 'ban', userid: 12, minutes: 0 }), { kind: 'ban', userid: 12, minutes: 0 })
  assert.deepEqual(validateAction({ kind: 'grant', userid: 3, role: 'admin', extra: 1 }), {
    kind: 'grant',
    userid: 3,
    role: 'admin'
  })
  for (const bad of [
    null,
    {},
    { kind: 'quit' },
    { kind: 'kick', userid: '12; quit' },
    { kind: 'kick', userid: 0 },
    { kind: 'kick', userid: 1.5 },
    { kind: 'grant', userid: 3, role: 'god' },
    { kind: 'team', userid: 3, team: 'X' },
    { kind: 'ban', userid: 3, minutes: -1 },
    { kind: 'ban', userid: 3, minutes: 600_000 },
    { kind: 'password', name: 'Bad"name', password: 'secret', role: 'admin' },
    { kind: 'password', name: 'Viper', password: 'a\\b"c', role: 'admin' },
    { kind: 'password', name: 'Viper', password: 'abc', role: 'admin' },
    { kind: 'password', name: 'Line\nbreak', password: 'secret', role: 'admin' },
    { kind: 'remove', id: -2 }
  ]) {
    assert.throws(() => validateAction(bad), Error, JSON.stringify(bad))
  }
})

test('while the server runs, each action is one of the plugin console commands', () => {
  assert.equal(consoleCommand({ kind: 'kick', userid: 12 }), 'oa_kick 12')
  assert.equal(consoleCommand({ kind: 'ban', userid: 12, minutes: 1440 }), 'oa_ban 12 1440')
  assert.equal(consoleCommand({ kind: 'team', userid: 4, team: 'SPEC' }), 'oa_team 4 SPEC')
  assert.equal(consoleCommand({ kind: 'grant', userid: 4, role: 'moderator' }), 'oa_grant 4 moderator')
  assert.equal(consoleCommand({ kind: 'revoke', userid: 4 }), 'oa_revoke 4')
  assert.equal(consoleCommand({ kind: 'invite', role: 'owner' }, '7k2-qx9'), 'oa_invite 7K2QX9 owner 10')
  // The password goes as its hash, never itself.
  assert.equal(
    consoleCommand({ kind: 'password', name: 'Lan Dude', password: 'hunter2', role: 'admin' }),
    `oa_password "Lan Dude" ${hash('hunter2')} admin`
  )
  assert.equal(consoleCommand({ kind: 'remove', id: 9 }), 'oa_remove 9')
})

test('while the server is stopped, Frag16 Server edits the file as the plugin would', () => {
  const entries = parseEntries(file, now)
  const invited = applyOffline(entries, { kind: 'invite', role: 'admin' }, '7k2-qx9', now)
  assert.deepEqual(invited.at(-1), {
    type: 'invite',
    id: 7,
    role: 'admin',
    match: 'code',
    value: hash('7K2QX9'),
    secret: '',
    until: seconds + 600,
    name: '',
    by: 'Frag16 Server'
  })
  // A name keeps one password: a new one replaces it.
  const renamed = applyOffline(
    entries,
    { kind: 'password', name: 'LAN Dude', password: 'new pass', role: 'admin' },
    '',
    now
  )
  assert.deepEqual(
    renamed
      .filter(entry => entry.match === 'password')
      .map(({ id, value, secret, role }) => ({ id, value, secret, role })),
    [{ id: 7, value: 'lan dude', secret: hash('new pass'), role: 'admin' }]
  )
  assert.deepEqual(
    applyOffline(entries, { kind: 'remove', id: 5 }).map(entry => entry.id),
    [1, 2, 3, 6]
  )
  assert.throws(() => applyOffline(entries, { kind: 'kick', userid: 3 }), /Start the server/)
})

test('the Players section gets each player user ID, role and bot flag from the plugin, by name', () => {
  const players = parsePlayers('"12" "2" "0" "Viper"\n"13" "0" "1" "Sable"\n"14" "0" "0" "It\'s me"\nbroken\n')
  assert.deepEqual([...players.keys()], ['Viper', 'Sable', "It's me"])
  const roster = withRoles(
    [
      { name: 'Viper', score: 3, seconds: 60 },
      { name: 'Sable', score: 1, seconds: -1 },
      { name: 'It"s me', score: 0, seconds: 5 },
      { name: 'New', score: 0, seconds: 1 }
    ],
    players
  )
  assert.deepEqual(roster, [
    { name: 'Viper', score: 3, seconds: 60, userid: 12, role: 'admin', bot: false },
    { name: 'Sable', score: 1, seconds: -1, userid: 13, bot: true },
    { name: 'It"s me', score: 0, seconds: 5, userid: 14, bot: false },
    { name: 'New', score: 0, seconds: 1 }
  ])
})

function engine(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-admins-'))
  fs.mkdirSync(path.join(root, 'engine', 'cstrike'), { recursive: true })
  return path.join(root, 'engine')
}

test('the file is written only into an engine folder, and in an addons folder Frag16 Server manages', () => {
  const root = engine()
  const entries = parseEntries(file, now)
  writeEntries(root, entries)
  assert.deepEqual(readEntries(root, now), entries)
  assert.ok(fs.existsSync(path.join(root, 'cstrike/addons/.frag16')))
  assert.throws(() => writeEntries(path.join(root, 'missing'), entries), /Install the engine/)
  const other = engine()
  fs.mkdirSync(path.join(other, 'cstrike/addons'))
  assert.throws(() => writeEntries(other, entries), /unmanaged/)
  assert.deepEqual(readEntries(path.join(root, 'missing')), [])
})

test('the controller edits the file while stopped, and sends the plugin its commands while online', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-controller-'))
  const root = path.join(folder, 'engine')
  fs.mkdirSync(path.join(root, 'cstrike'), { recursive: true })
  const controller = createController({ root, file: path.join(folder, 'server.json'), bundle: null, hasTray: false })
  const result = (await controller.handlers.adminAction({ kind: 'invite', role: 'moderator' })) as {
    code: string
    invites: unknown[]
  }
  assert.match(result.code, /^[A-Z2-9]{3}-[A-Z2-9]{3}$/)
  assert.equal(result.invites.length, 1)
  const saved = fs.readFileSync(path.join(dataDir(root), adminsFile), 'utf8')
  assert.ok(saved.includes(sha256(normalCode(result.code))) && !saved.includes(normalCode(result.code)))
  await assert.rejects(async () => controller.handlers.adminAction({ kind: 'kick', userid: 3 }), /Start the server/)
  assert.deepEqual(controller.handlers.admins(undefined), view(readEntries(root)))

  // Online: the line goes to the console, and the answer waits for the plugin to write its file.
  const sent: string[] = []
  const entries: Entry[] = readEntries(root)
  controller.server.run = {
    settings: { ...controller.settings(), amxx: { enabled: true, plugins: [] } },
    notes: notes({ amxxLoaded: true }),
    link: {
      send: (line: string) => {
        sent.push(line)
        // Like the plugin, only its own commands write its file. The server's other lines (its download address,
        // once it's online) must not, or a write for one could land just before the list reads the file.
        if (!line.startsWith('oa_')) return
        setTimeout(
          () =>
            writeEntries(
              root,
              entries.filter(entry => !line.endsWith(' ' + entry.id))
            ),
          100
        )
      },
      close: () => {}
    }
  } as never
  try {
    controller.server.update('Online')
    const removed = (await controller.handlers.adminAction({ kind: 'remove', id: entries[0]?.id })) as {
      invites: unknown[]
    }
    assert.deepEqual(
      sent.filter(line => line.startsWith('oa_')),
      [`oa_remove ${entries[0]?.id}`]
    )
    assert.equal(removed.invites.length, 0)
    controller.server.update('Starting')
    await assert.rejects(async () => controller.handlers.adminAction({ kind: 'kick', userid: 3 }), /come online/)
  } finally {
    // Online, the server opened its game port: a failed check mustn't leave it open, holding the test run.
    controller.server.run = null
    await controller.close()
  }
})

test('a wait for the plugin gives up after its limit', async () => {
  let value = 1
  setTimeout(() => {
    value = 2
  }, 60)
  assert.equal(await changeOf(() => value, 1, 500), true)
  assert.equal(await changeOf(() => value, 2, 120), false)
})

test("while the server runs, the Players section's roster carries each player's role, and the admins file's last change", async t => {
  // A stand-in game server answering the info and player queries.
  const socket = dgram.createSocket('udp4')
  t.after(() => socket.close())
  socket.bind(0, '127.0.0.1')
  await once(socket, 'listening')
  const player = (id: number, name: string, score: number, time: number) => {
    const data = Buffer.alloc(8)
    data.writeInt32LE(score)
    data.writeFloatLE(time, 4)
    return Buffer.concat([Buffer.from([id]), Buffer.from(name + '\0'), data])
  }
  const info = Buffer.concat([
    Buffer.from('ffffffff4931', 'hex'),
    Buffer.from('Server\0de_dust2\0cstrike\0Counter-Strike\0'),
    Buffer.from([0, 0, 2, 16])
  ])
  const players = Buffer.concat([
    Buffer.from('ffffffff4402', 'hex'),
    player(0, 'Viper', 3, 60),
    player(1, 'Sable', 1, -1)
  ])
  socket.on('message', (message, peer) => {
    const hex = message.toString('hex')
    const reply =
      hex === 'ffffffff55ffffffff'
        ? Buffer.from('ffffffff4101020304', 'hex')
        : hex.startsWith('ffffffff55')
          ? players
          : info
    socket.send(reply, peer.port, peer.address)
  })
  const root = engine()
  writeEntries(root, parseEntries(file, now))
  fs.writeFileSync(path.join(dataDir(root), 'frag16_players.ini'), '"12" "2" "0" "Viper"\n"13" "0" "1" "Sable"\n')
  const server = new Server(() => {
    throw Error('not started')
  })
  const settings = { ...defaults(), amxx: { enabled: true, plugins: [], options: {} } }
  const run: Run = { settings, notes: notes({ amxxLoaded: true }), root, map: 'de_dust2' }
  server.run = run
  await server.poll(run, socket.address().port)
  assert.deepEqual(server.state.roster, [
    { name: 'Viper', score: 3, seconds: 60, userid: 12, role: 'admin', bot: false },
    { name: 'Sable', score: 1, seconds: -1, userid: 13, bot: true }
  ])
  assert.equal(server.state.adminsChanged, fs.statSync(path.join(dataDir(root), adminsFile)).mtimeMs)
  // Without AMX Mod X there is no plugin to ask.
  const plain: Run = { ...run, settings: { ...settings, amxx: { enabled: false, plugins: [], options: {} } } }
  server.run = plain
  await server.poll(plain, socket.address().port)
  assert.deepEqual(server.state.roster, [
    { name: 'Viper', score: 3, seconds: 60 },
    { name: 'Sable', score: 1, seconds: -1 }
  ])
  assert.equal(server.state.adminsChanged, undefined)
  server.run = null
})
