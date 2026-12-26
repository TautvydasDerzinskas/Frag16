import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { downloadGame, steamArgs, steamProgress } from '../src/games/cs16/steam.ts'
import type { Progress } from '../src/shared/types.ts'

/**
 * A stand-in for SteamCMD, run by Node: it checks its arguments, counts its runs beside the install folder, prints a
 * progress line, and installs the game files from run `succeedOn` on (never, if 0). With `hang`, it waits to be killed.
 */
function fakeSteam(
  t: TestContext,
  succeedOn: number,
  hang = false
): { command: string[]; folder: string; runs: () => number } {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-steam-'))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const script = path.join(temp, 'steamcmd.cjs')
  fs.writeFileSync(
    script,
    `
const fs = require('node:fs'), path = require('node:path')
const args = process.argv.slice(2)
if (args.join(' ') !== ${JSON.stringify(steamArgs(path.join(temp, 'game')).join(' '))}) { console.log('FAILED bad arguments'); process.exit(1) }
const dir = args[args.indexOf('+force_install_dir') + 1]
const counter = path.join(dir, '..', 'runs')
const run = fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) + 1 : 1
fs.writeFileSync(counter, String(run))
console.log('[ 50%] Downloading update (20,480 of 40,960 KB)...')
console.log(' Update state (0x61) downloading, progress: 50.00 (300000000 / 600000000)')
if (${hang}) setInterval(() => {}, 1000)
else if (${succeedOn} && run >= ${succeedOn}) {
  for (const [file, text] of [['valve/gfx.wad', 'wad'], ['cstrike/liblist.gam', 'game "Counter-Strike"']]) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    fs.writeFileSync(path.join(dir, file), text)
  }
  console.log("Success! App '90' fully installed.")
} else console.log("Error! App '90' state is 0x202 after update job.")
`
  )
  const folder = path.join(temp, 'game')
  return {
    command: [process.execPath, script],
    folder,
    runs: () => Number(fs.readFileSync(path.join(temp, 'runs'), 'utf8'))
  }
}

test("SteamCMD's progress lines give their stage and bytes, its own update included", () => {
  assert.deepEqual(steamProgress(' Update state (0x61) downloading, progress: 42.17 (252000000 / 597565441)'), {
    stage: 'downloading',
    done: 252000000,
    total: 597565441
  })
  assert.deepEqual(steamProgress(' Update state (0x81) verifying update, progress: 7.44 (44457364 / 597565441)'), {
    stage: 'verifying update',
    done: 44457364,
    total: 597565441
  })
  assert.deepEqual(steamProgress('[ 10%] Downloading update (4,096 of 40,960 KB)...'), {
    stage: 'updating SteamCMD',
    done: 4096000,
    total: 40960000
  })
  assert.equal(steamProgress(' Update state (0x3) reconfiguring, progress: 0.00 (0 / 0)'), undefined)
  assert.equal(steamProgress("Success! App '90' fully installed."), undefined)
})

test('SteamCMD signs in anonymously and installs app 90 with Counter-Strike into the game folder', () => {
  assert.deepEqual(steamArgs('/data/game'), [
    '+force_install_dir',
    '/data/game',
    '+login',
    'anonymous',
    '+app_set_config',
    '90',
    'mod',
    'cstrike',
    '+app_update',
    '90',
    'validate',
    '+quit'
  ])
})

test('a download that stops short runs SteamCMD again until the game files are there', async t => {
  const steam = fakeSteam(t, 2)
  const logs: string[] = []
  const progress: (Progress | null)[] = []
  await downloadGame(
    steam.command,
    steam.folder,
    message => logs.push(message),
    new AbortController().signal,
    value => progress.push(value)
  )
  assert.equal(steam.runs(), 2)
  assert.ok(fs.existsSync(path.join(steam.folder, 'cstrike', 'liblist.gam')))
  assert.ok(
    logs.some(line => line.includes('Trying again (2 of 5)')),
    logs.join('\n')
  )
  assert.ok(logs.includes("Steam: Error! App '90' state is 0x202 after update job."))
  assert.equal(logs.at(-1), 'Counter-Strike 1.6 game files downloaded.')
  assert.deepEqual(progress.slice(0, 3), [
    { stage: 'updating SteamCMD', done: 20480000, total: 40960000 },
    { stage: 'downloading', done: 300000000, total: 600000000 },
    null
  ])
})

test('a download gives up after five runs without the game files', async t => {
  const steam = fakeSteam(t, 0)
  await assert.rejects(
    downloadGame(
      steam.command,
      steam.folder,
      () => {},
      new AbortController().signal,
      () => {}
    ),
    /Steam did not finish downloading the game data/
  )
  assert.equal(steam.runs(), 5)
})

test('stopping a download ends SteamCMD and runs it no more', async t => {
  const steam = fakeSteam(t, 1, true)
  const abort = new AbortController()
  const progress: (Progress | null)[] = []
  const download = downloadGame(
    steam.command,
    steam.folder,
    () => {},
    abort.signal,
    value => {
      progress.push(value)
      if (value?.stage === 'downloading') abort.abort()
    }
  )
  await assert.rejects(download, /Game data download stopped/)
  assert.equal(steam.runs(), 1)
  assert.equal(progress.at(-1), null)
})
