// The Server class runs any game's server: everything it knows of the game it asks the game's driver. These tests give
// it a driver of a game that doesn't exist.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { GameDriver } from '../src/games/driver.ts'
import { defaults } from '../src/main/config.ts'
import { type Run, Server } from '../src/main/server.ts'
import type { ServerInfo, Settings } from '../src/shared/types.ts'

type Notes = { heard: string[] }

/** A game whose server answers `answer.info`, and which notes in `calls` what it was asked while the server ran. */
function testbed(calls: string[], answer: { info?: ServerInfo }): GameDriver<Settings, Notes> {
  const unused = (): never => {
    throw Error('Not asked in these tests.')
  }
  return {
    engine: 'Testbed',
    defaults: unused,
    validate: unused,
    refresh: unused,
    plan: unused,
    hasData: () => true,
    runtime: { installed: () => true, outdated: () => false, install: unused, update: unused },
    canDownload: () => false,
    noDownload: 'The testbed has nothing to download.',
    download: unused,
    control: unused,
    query: async () => answer.info,
    players: async () => [{ name: 'Ann', score: 1, seconds: 5 }],
    begin: () => ({ heard: [] }),
    heard: (run, line) => {
      run.notes.heard.push(line)
    },
    configure: (_run, next, rotationChanged) => [`name ${next.name}`, ...(rotationChanged ? ['rotation again'] : [])],
    downloadFrom: url => `fetch ${url}`,
    changeMap: (_run, map) => {
      if (map !== 'yard2') throw Error('The testbed has no such map.')
      return 'go ' + map
    },
    commands: () => ['who'],
    mapChanged: run => calls.push(`map was ${run.map}`),
    online: (_run, players) => ({ roster: players?.map(player => ({ ...player, bot: true })), unconfirmed: ['x'] }),
    answered: () => calls.push('answered'),
    rotate: (_run, due) => calls.push(`rotate to ${due.next} with ${due.players}`)
  }
}

function running(calls: string[] = [], answer: { info?: ServerInfo } = {}) {
  const sent: string[] = []
  const server = new Server(
    () => {
      throw Error('Not started in these tests.')
    },
    () => null,
    () => testbed(calls, answer)
  )
  const notes: Notes = { heard: [] }
  const settings: Settings = { ...defaults(), name: 'Arena', map: 'yard', pool: [] }
  const run: Run = {
    settings,
    notes,
    child: {} as NonNullable<Run['child']>,
    link: { send: line => sent.push(line), close: () => {} }
  }
  server.run = run
  return { server, run, notes, settings, sent }
}

test("the console's lines, saved settings and typed commands go through the game's driver", () => {
  const { server, run, notes, settings, sent } = running()
  server.update('Online')

  server.heard(run, '\u001b[32m[12:00:00] loaded\u001b[0m')
  assert.deepEqual(notes.heard, ['loaded'], 'the driver hears the line without colours or its time')
  assert.equal(server.logs.at(-1)?.message, 'loaded')

  run.mapSince = 1
  server.configure({ ...settings, name: 'Yard' })
  assert.deepEqual(sent, ['name Yard'])
  assert.equal(run.mapSince, 1, "the map's time runs on when the rotation is as it was")
  server.configure({ ...settings, name: 'Yard', rotate: true })
  assert.deepEqual(sent.slice(1), ['name Yard', 'rotation again'])
  assert.ok(run.mapSince > 1, "a changed rotation starts the map's time over")
  assert.equal(run.settings.rotate, true)

  sent.length = 0
  server.command('who')
  assert.throws(() => server.command('status'), /Unknown command/, "another game's command isn't let through")
  server.command('changelevel yard2')
  assert.throws(() => server.changeMap('cellar'), /no such map/)
  server.downloadFrom('http://203.0.113.7:27015/')
  assert.deepEqual(sent, ['who', 'go yard2', 'fetch http://203.0.113.7:27015/'])
  server.command('help')
  assert.equal(server.logs.at(-1)?.message, 'Commands: who, say <message>, changelevel <map>, clear, help')
})

test("an answer from the server gets the game's own state, and its rotation is the game's to carry out", async () => {
  const calls: string[] = []
  const answer: { info?: ServerInfo } = { info: { name: 'Arena', map: 'yard', players: 1, slots: 8 } }
  const { server, run, settings } = running(calls, answer)

  await server.poll(run, 1)
  assert.equal(server.state.status, 'Online')
  assert.deepEqual(server.state.roster, [{ name: 'Ann', score: 1, seconds: 5, bot: true }])
  assert.deepEqual(server.state.unconfirmed, ['x'])
  assert.equal(server.state.next, undefined)
  assert.deepEqual(calls, ['map was undefined', 'answered'], 'a server that does not rotate has no rotation to see to')

  calls.length = 0
  run.settings = {
    ...settings,
    rotate: true,
    pool: [
      { map: 'yard', minutes: 5 },
      { map: 'yard2', minutes: 5 }
    ]
  }
  await server.poll(run, 1)
  assert.equal(server.state.next, 'yard2')
  assert.deepEqual(calls, ['answered', 'rotate to yard2 with 1'], 'the same map is not a new one')

  calls.length = 0
  answer.info = undefined
  run.deadline = 0
  await server.poll(run, 1)
  assert.equal(server.state.status, 'No response')
  assert.match(server.logs.at(-1)?.message ?? '', /^No reply from Testbed\./)
  assert.deepEqual(calls, [])
})
