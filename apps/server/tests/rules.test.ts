import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { defaults, validate } from '../src/main/config.ts'
import { stdioLink } from '../src/main/console.ts'
import { JOINS_PER_ADDRESS, writeConfig } from '../src/games/cs16/launch.ts'
import { changes, ruleCvars, validateRules } from '../src/games/cs16/rules.ts'
import { Server } from '../src/main/server.ts'
import { notes } from '../src/games/cs16/run.ts'
import {
  defaultRules,
  formatMinutes,
  formatMoney,
  ruleApplies,
  setByMode,
  step,
  steps
} from '../src/games/cs16/options.ts'
import type { Settings } from '../src/shared/types.ts'

test('a profile saved before game rules existed gets the defaults, and one missing a newer rule gets its default', () => {
  const { rules, ...old } = defaults()
  assert.deepEqual(rules, defaultRules())
  assert.deepEqual(validate(old).rules, defaultRules())
  const { footsteps, ...partial } = { ...defaultRules(), friendlyFire: true }
  assert.equal(footsteps, true)
  assert.deepEqual(validateRules(partial), { ...defaultRules(), friendlyFire: true })
})

test('game rules of the wrong kind or out of range are refused', () => {
  for (const bad of [
    null,
    [],
    'on',
    { friendlyFire: 1 },
    { deadView: 'enemy' },
    { roundTime: 0.75 },
    { roundTime: 9.25 },
    { roundTime: 2.4 },
    { roundTime: '2' },
    { freezeTime: -1 },
    { freezeTime: 16 },
    { freezeTime: 2.5 },
    { buyTime: 0 },
    { buyTime: 5.25 },
    { startMoney: 700 },
    { startMoney: 16001 },
    { startMoney: 900.5 }
  ]) {
    assert.throws(() => validateRules(bad), /rules|range/, JSON.stringify(bad))
  }
  // Money needn't be one of the stepper's amounts.
  assert.equal(validateRules({ startMoney: 900 }).startMoney, 900)
  assert.equal(validateRules({ roundTime: 9, buyTime: 0.25, freezeTime: 0 }).roundTime, 9)
})

// The game library's own defaults (ReGameDLL's dlls/game.cpp, voice_gamemgr.cpp; the engine's mp_footsteps), apart from
// a 2.5-minute round and the dead watching their own team in first person (mp_forcecamera 2): no free look, no enemy.
const STOCK = [
  'mp_friendlyfire 0',
  'mp_autoteambalance 1',
  'mp_limitteams 2',
  'sv_alltalk 0',
  'mp_flashlight 0',
  'mp_footsteps 1',
  'mp_autokick 1',
  'mp_forcecamera 2',
  'mp_forcechasecam 2',
  'mp_roundtime 2.5',
  'mp_freezetime 3',
  'mp_buytime 0.5',
  'mp_startmoney 800'
]

test("new servers keep the game's own rules, apart from the round, freeze and buy times and what the dead watch", () => {
  assert.deepEqual(ruleCvars(defaultRules()), STOCK)
  assert.deepEqual(ruleCvars(validateRules(undefined)), STOCK)
  // A profile that chose a dead view keeps it.
  assert.equal(validateRules({ deadView: 'any' }).deadView, 'any')
  assert.ok(ruleCvars({ ...defaultRules(), deadView: 'any' }).includes('mp_forcecamera 0'))
})

test('each rule sets its console variables', () => {
  const open = ruleCvars({
    ...defaultRules(),
    teamBalance: false,
    deadView: 'team',
    kickTeamKillers: false,
    flashlight: true
  })
  for (const line of [
    'mp_autoteambalance 0',
    'mp_limitteams 0',
    'mp_forcecamera 1',
    'mp_forcechasecam 1',
    'mp_autokick 0',
    'mp_flashlight 1'
  ]) {
    assert.ok(open.includes(line), line)
  }
  // Every rule says when it reaches a running server.
  assert.deepEqual(Object.keys(ruleApplies).sort(), Object.keys(defaultRules()).sort())
  // Not at the next round: players already in a team keep their own money.
  assert.equal(ruleApplies.startMoney, 'new players')
})

test('a live change sends only the variables that changed', () => {
  const before = ruleCvars(defaultRules())
  assert.deepEqual(changes(before, before), [])
  assert.deepEqual(changes(before, ruleCvars({ ...defaultRules(), teamBalance: false, roundTime: 3 })), [
    'mp_autoteambalance 0',
    'mp_limitteams 0',
    'mp_roundtime 3'
  ])
})

test('steppers walk their values and keep an off-step value in order', () => {
  assert.equal(step(steps.roundTime, 2.5, 1), 2.75)
  assert.equal(step(steps.roundTime, 1, -1), 1)
  assert.equal(step(steps.roundTime, 9, 1), 9)
  assert.equal(step(steps.startMoney, 900, 1), 1000)
  assert.equal(step(steps.startMoney, 900, -1), 800)
  assert.equal(step(steps.startMoney, 16000, 1), 16000)
  assert.equal(steps.roundTime.length, 33)
  assert.equal(formatMinutes(0.25), '15 s')
  assert.equal(formatMinutes(1), '1 min')
  assert.equal(formatMinutes(2.5), '2 min 30 s')
  assert.equal(formatMinutes(1.75), '1 min 45 s')
  assert.equal(formatMoney(16000), '$16,000')
})

test('Zombie Plague is named as the setter of the rules it forces', () => {
  assert.equal(setByMode(['statsx', 'zombie_plague'], 'buyTime'), 'Zombie Plague')
  assert.equal(setByMode(['zombie_plague'], 'flashlight'), 'Zombie Plague')
  assert.equal(setByMode(['zombie_plague'], 'friendlyFire'), undefined)
  assert.equal(setByMode(['war3ft'], 'buyTime'), undefined)
})

test('server.cfg holds the rules, so each new map keeps them', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-rules-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'cstrike'))
  writeConfig(root, {
    name: 'Rules',
    listed: false,
    rules: { ...defaultRules(), allTalk: true, startMoney: 16000 }
  })
  const config = fs.readFileSync(path.join(root, 'cstrike/server.cfg'), 'utf8').split('\n')
  assert.ok(config.includes('hostname "Rules"'))
  assert.ok(config.includes('sv_alltalk 1'))
  assert.ok(config.includes('mp_startmoney 16000'))
})

test('players from one address all join, however many load at once', t => {
  // Web players all come from one address (the play page's bridge or frag16.com's relay), as a school's do.
  assert.equal(JOINS_PER_ADDRESS, 0, "Xash3D FWGS's sv_connect_max_per_ip: 0 for no limit")
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-joins-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'cstrike'))
  writeConfig(root, { name: 'Joins', listed: true, rules: defaultRules() })
  const config = fs.readFileSync(path.join(root, 'cstrike/server.cfg'), 'utf8').split('\n')
  assert.ok(config.includes('sv_connect_max_per_ip 0'), 'a new map keeps it off')
})

test('saving rules while the server runs sends the changes to its console', () => {
  const server = new Server(() => {
    throw Error('not started here')
  })
  const sent: string[] = []
  const child = { stdin: { write: (text: string) => sent.push(text) } } as unknown as ChildProcessWithoutNullStreams
  const settings: Settings = defaults()
  server.run = { settings, notes: notes(), child, link: stdioLink(child) }
  server.configure({ ...settings, rules: { ...settings.rules, friendlyFire: true, freezeTime: 5 } })
  assert.deepEqual(sent, ['mp_friendlyfire 1\n', 'mp_freezetime 5\n'])
  sent.length = 0
  server.configure({ ...settings, name: 'Renamed', rules: { ...settings.rules, friendlyFire: true, freezeTime: 5 } })
  assert.deepEqual(sent, ['hostname "Renamed"\n'])
})

test('the shield rule reaches a running server only through AMX Mod X', () => {
  const sent: string[] = []
  const child = { stdin: { write: (text: string) => sent.push(text) } } as unknown as ChildProcessWithoutNullStreams
  const shield = (settings: Settings): Settings => ({ ...settings, rules: { ...settings.rules, shield: true } })
  for (const enabled of [true, false]) {
    const server = new Server(() => {
      throw Error('not started here')
    })
    const settings: Settings = { ...defaults(), amxx: { enabled, plugins: [], options: {} } }
    server.run = { settings, notes: notes(), child, link: stdioLink(child) }
    sent.length = 0
    server.configure(shield(settings))
    assert.deepEqual(sent, enabled ? ['frag16_shield 1\n'] : [])
  }
  assert.equal(validateRules({ shield: true }).shield, true)
  assert.throws(() => validateRules({ shield: 'yes' }), /rules/)
})

test('warmup is on by default and its switch reaches a running server only through AMX Mod X', () => {
  assert.equal(defaultRules().warmup, true)
  // Profiles saved before the rule existed get the warmup too.
  assert.equal(validateRules({ friendlyFire: true }).warmup, true)
  assert.equal(validateRules({ warmup: false }).warmup, false)
  assert.throws(() => validateRules({ warmup: 'off' }), /rules/)
  assert.throws(() => validateRules({ warmup: 0 }), /rules/)
  assert.equal(ruleApplies.warmup, 'next map')
  const sent: string[] = []
  const child = { stdin: { write: (text: string) => sent.push(text) } } as unknown as ChildProcessWithoutNullStreams
  for (const enabled of [true, false]) {
    const server = new Server(() => {
      throw Error('not started here')
    })
    const settings: Settings = { ...defaults(), amxx: { enabled, plugins: [], options: {} } }
    server.run = { settings, notes: notes(), child, link: stdioLink(child) }
    sent.length = 0
    server.configure({ ...settings, rules: { ...settings.rules, warmup: false } })
    assert.deepEqual(sent, enabled ? ['frag16_warmup 0\n'] : [])
  }
})

test('the bomb countdown is on by default and reaches a running server only through AMX Mod X', () => {
  assert.equal(defaultRules().bombTimer, true)
  // Profiles saved before the rule existed get the countdown too.
  assert.equal(validateRules({ friendlyFire: true }).bombTimer, true)
  assert.equal(validateRules({ bombTimer: false }).bombTimer, false)
  assert.throws(() => validateRules({ bombTimer: 1 }), /rules/)
  const sent: string[] = []
  const child = { stdin: { write: (text: string) => sent.push(text) } } as unknown as ChildProcessWithoutNullStreams
  for (const enabled of [true, false]) {
    const server = new Server(() => {
      throw Error('not started here')
    })
    const settings: Settings = { ...defaults(), amxx: { enabled, plugins: [], options: {} } }
    server.run = { settings, notes: notes(), child, link: stdioLink(child) }
    sent.length = 0
    server.configure({ ...settings, rules: { ...settings.rules, bombTimer: false } })
    assert.deepEqual(sent, enabled ? ['frag16_bombtimer 0\n'] : [])
  }
})
