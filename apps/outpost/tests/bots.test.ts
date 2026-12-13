import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { botCvars, names, prepareBots, validateBots, yapbConfig } from '../src/main/bots.ts'
import { defaults, validate } from '../src/main/config.ts'
import { stdioLink } from '../src/main/console.ts'
import { refreshConfig } from '../src/main/launch.ts'
import { botPath } from '../src/main/runtime.ts'
import { Server } from '../src/main/server.ts'
import { botCount, defaultBots } from '../src/shared/game.ts'
import type { Bots, Settings } from '../src/shared/types.ts'

function engine(t: TestContext, withBots = true): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-bots-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'cstrike', 'dlls'), { recursive: true })
  if (withBots && botPath) fs.writeFileSync(path.join(root, 'cstrike', botPath), 'yapb')
  return root
}

const on = (bots: Partial<Bots> = {}): Pick<Settings, 'bots'> => ({
  bots: { ...defaultBots(), enabled: true, ...bots }
})

test('a profile saved before bots existed has them off, and bots never fill past the player slots', () => {
  const { bots, ...old } = defaults()
  assert.deepEqual(bots, defaultBots())
  assert.equal(bots.enabled, false)
  assert.deepEqual(validate(old).bots, defaultBots())
  assert.equal(validate({ ...old, slots: 4 }).bots.fill, 4)
  assert.equal(validate({ ...defaults(), slots: 8, bots: { ...defaultBots(), fill: 20 } }).bots.fill, 8)
  assert.deepEqual(validateBots({ enabled: true }, 16), { ...defaultBots(), enabled: true })
})

test('bot settings of the wrong kind or out of range are refused', () => {
  for (const bad of [
    null,
    [],
    'on',
    { enabled: 'yes' },
    { fill: 0 },
    { fill: 33 },
    { fill: 2.5 },
    { skill: -1 },
    { skill: 5 },
    { skill: 1.5 },
    { waitForPlayer: 1 },
    { team: 'ct' },
    { team: 'spectator' }
  ]) {
    assert.throws(() => validateBots(bad, 32), /bot|Bots/, JSON.stringify(bad))
  }
})

test('bots fill the server up to their number, wait for a person and leave a slot free', () => {
  const bots = { ...defaultBots(), enabled: true, fill: 6 }
  assert.equal(botCount(bots, 0, 16), 0, 'waiting for a person')
  assert.equal(botCount({ ...bots, waitForPlayer: false }, 0, 16), 6)
  assert.equal(botCount(bots, 3, 16), 3)
  assert.equal(botCount(bots, 6, 16), 0)
  assert.equal(botCount(bots, 9, 16), 0)
  assert.equal(botCount({ ...bots, fill: 16 }, 1, 16), 14, 'one slot stays free for the next person')
  assert.equal(botCount({ ...bots, enabled: false }, 3, 16), 0)
})

test("YaPB's variables follow the bot settings", () => {
  assert.deepEqual(botCvars(on({ fill: 8, skill: 4, waitForPlayer: false, team: 'CT' }).bots), [
    'yb_quota 8',
    'yb_difficulty 4',
    'yb_join_after_player 0',
    'yb_join_team CT'
  ])
  // Turned off, the quota drops to nothing and YaPB kicks its bots.
  assert.equal(botCvars(defaultBots())[0], 'yb_quota 0')
  const config = yapbConfig(on().bots).split('\n')
  for (const line of [
    'yb_quota_mode fill',
    'yb_quota 6',
    'yb_radio_mode 1',
    'yb_graph_url_upload ""',
    'yb_graph_auto_collect_db 0'
  ]) {
    assert.ok(config.includes(line), line)
  }
})

test('YaPB is set up as a Metamod plugin with its config, names and certificates', { skip: !botPath }, t => {
  assert.ok(botPath)
  const root = engine(t)
  const plugins = path.join(root, 'cstrike/addons/metamod/plugins.ini')
  fs.mkdirSync(path.dirname(plugins), { recursive: true })
  fs.writeFileSync(path.join(root, 'cstrike/addons/.outpost'), '')
  fs.writeFileSync(plugins, 'mac addons/amxmodx/dlls/amxmodx.dylib\n')
  assert.deepEqual(prepareBots(root, on({ fill: 5 }), true), [])
  const lines = fs.readFileSync(plugins, 'utf8').trim().split('\n')
  assert.equal(lines.length, 2)
  assert.match(lines[1] ?? '', new RegExp(` ${botPath.replace('.', '\\.')}$`))
  const conf = (file: string) => fs.readFileSync(path.join(root, 'cstrike/addons/yapb/conf', file), 'utf8')
  assert.match(conf('yapb.cfg'), /^yb_quota 5$/m)
  assert.match(conf('custom.cfg'), /ZMDetectCvar = zp_gamemode_delay/)
  assert.match(conf('custom.cfg'), /CheckConnectivityHost = raw\.githubusercontent\.com:443/)
  assert.deepEqual(
    conf('names.cfg')
      .trim()
      .split('\n')
      .slice(1, -1)
      .map(line => line.trim()),
    names
  )
  assert.match(conf('extra/cacert.pem'), /^-----BEGIN CERTIFICATE-----/)
  // A save while the server runs rewrites yapb.cfg for the next map.
  refreshConfig(root, {
    ...defaults(),
    amxx: { enabled: false, plugins: [] },
    bots: { ...defaultBots(), enabled: true, fill: 9 }
  })
  assert.match(conf('yapb.cfg'), /^yb_quota 9$/m)
})

test('without Metamod the engine loads YaPB as the game library', { skip: !botPath }, t => {
  const root = engine(t)
  assert.deepEqual(prepareBots(root, on(), false), ['-dll', botPath])
  assert.ok(fs.existsSync(path.join(root, 'cstrike/addons/.outpost')))
})

test('without YaPB, bots must stay off', { skip: !botPath }, t => {
  const root = engine(t, false)
  assert.deepEqual(prepareBots(root, { bots: defaultBots() }, true), [])
  assert.ok(!fs.existsSync(path.join(root, 'cstrike/addons')))
  assert.throws(() => prepareBots(root, on(), true), /YaPB/)
  const other = engine(t)
  fs.mkdirSync(path.join(other, 'cstrike/addons'))
  assert.throws(() => prepareBots(other, on(), true), /unmanaged/)
})

test('bot changes reach a running server only when YaPB loaded with it', () => {
  const sent: string[] = []
  const child = { stdin: { write: (text: string) => sent.push(text) } } as unknown as ChildProcessWithoutNullStreams
  for (const bots of [true, false]) {
    const server = new Server(() => {
      throw Error('not started here')
    })
    const settings: Settings = { ...defaults(), amxx: { enabled: false, plugins: [] } }
    server.run = { settings, readyPlugins: new Set(), child, link: stdioLink(child), bots }
    sent.length = 0
    server.configure({ ...settings, bots: { ...settings.bots, enabled: true, skill: 3 } })
    assert.deepEqual(sent, bots ? ['yb_quota 6\n', 'yb_difficulty 3\n'] : [])
  }
})
