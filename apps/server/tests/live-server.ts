// Installs the real engine, CS server module and YaPB from the pinned engine release into a temporary folder, then runs a real
// server the way Frag16 Server does: bots fill it, settings saved while it runs reach it, and it stops cleanly. CI runs
// this on Linux and Windows; it runs on macOS too. It needs two things:
//   GAME_DATA_DIR or server-data    the folder holding valve/ and cstrike/ (Valve's game data, never committed)
//   network access                  to GitHub, for the engine downloads and YaPB's navigation graph
// Set FRAG16_ENGINE to an installed engine folder to copy it instead of downloading, and LIVE_CONSOLE=xrcon to reach
// the console the Windows way (XRCON and the engine log) on another system.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import type { Settings } from '../src/shared/types.ts'
import { bundleName, supported } from '../src/games/cs16/amxx.ts'
import { defaults, validate } from '../src/main/config.ts'
import type { ConsoleKind } from '../src/main/console.ts'
import { plan } from '../src/games/cs16/launch.ts'
import { query } from '../src/games/cs16/query.ts'
import { botsInstalled, install, installBots, installed } from '../src/main/runtime.ts'
import { Server } from '../src/main/server.ts'

const SERVER_APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GAME = path.resolve(process.env.GAME_DATA_DIR ?? path.join(SERVER_APP, 'server-data'))
const PORT = Number(process.env.LIVE_PORT ?? 27061)
// Where AMX Mod X is built (Apple Silicon, Linux x64, Windows x64), Frag16 Server always runs it, so YaPB loads through
// Metamod there. Elsewhere it loads with -dll.
const BUNDLE = supported ? path.join(SERVER_APP, 'build', bundleName) : null
const CONSOLE = process.env.LIVE_CONSOLE as ConsoleKind | undefined

/** Waits until `check` returns something, polling each second, or fails saying what it waited for. */
async function until<T>(
  what: string,
  seconds: number,
  check: () => Promise<T | false | undefined> | T | false | undefined
): Promise<T> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await delay(1000)) {
    const value = await check()
    if (value !== undefined && value !== false) return value
  }
  throw Error(`Timed out after ${seconds} s waiting for ${what}.`)
}

async function main(): Promise<void> {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-live-'))
  const root = path.join(temp, 'engine-v1')
  const server = new Server(settings => ({ ...plan(settings, root, BUNDLE), ...(CONSOLE ? { console: CONSOLE } : {}) }))
  server.on('log', ({ level, message }) => console.log(`[${level}] ${message}`))
  try {
    const log = (message: string, level = 'info') => console.log(`[install ${level}] ${message}`)
    if (process.env.FRAG16_ENGINE) {
      fs.cpSync(process.env.FRAG16_ENGINE, root, { recursive: true })
      // An engine installed before Frag16 Server shipped bots gets them as the app would add them.
      if (!botsInstalled(root)) await installBots(root, log)
    } else {
      await install(root, log)
    }
    assert.ok(installed(root), 'the engine and CS server module are installed')
    assert.ok(botsInstalled(root), 'YaPB is installed')

    const settings: Settings = validate({
      ...defaults(),
      name: 'Frag16 Server Live',
      folder: GAME,
      port: PORT,
      bots: { enabled: true, fill: 4, skill: 1, playWhenEmpty: true, team: 'any' }
    })
    await server.start(settings)
    assert.equal(server.state.error, undefined)
    const online = await until(
      'the server to answer queries',
      90,
      () => server.state.status === 'Online' && query(PORT)
    )
    console.log('Online:', online)
    if (BUNDLE) {
      await until('AMX Mod X to load', 30, () => server.state.amxxLoaded)
      console.log('AMX Mod X loaded.')
    }

    // Fill to 4 on an empty server that doesn't wait for a person: 4 bots.
    await until('4 bots', 120, async () => (await query(PORT))?.bots === 4)
    console.log('4 bots joined.')

    // Saving while running goes through the server's console: the name at once, then the bot quota.
    const renamed: Settings = { ...settings, name: 'Frag16 Server Live Renamed', bots: { ...settings.bots, fill: 2 } }
    server.configure(renamed)
    await until('the new name', 20, async () => (await query(PORT))?.name === renamed.name)
    await until('2 bots after lowering the fill', 90, async () => (await query(PORT))?.bots === 2)
    console.log('Live changes reached the server.')

    assert.ok(
      server.logs.some(entry => entry.level === 'output'),
      'the console shows the server output'
    )
    // Stop kills the engine if quit hasn't ended it in 2 s, and still reports Offline: only the process shows which.
    const engine = server.run?.child
    assert.ok(engine, 'the server runs the engine')
    await Promise.race([
      server.stop(),
      delay(15000).then(() => {
        throw Error('The server did not stop in 15 s.')
      })
    ])
    assert.equal(engine.signalCode, null, 'the engine quit when told to, without being killed')
    assert.equal(server.state.status, 'Offline')
    assert.equal(await query(PORT), undefined)
    console.log('Live server checks passed.')
  } finally {
    // Never leave a server behind, whatever failed.
    const child = server.run?.child
    if (child && child.exitCode === null) {
      child.kill('SIGKILL')
      await delay(1000)
    }
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
