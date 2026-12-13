// Runs the Pawn checks from native/checks in a headless dedicated server with the built AMX Mod X bundle, then fails
// on any check that reports a failure or never reports. It needs three things this machine may not have:
//   npm run build:amxx                  the bundle with its checks (Apple Silicon only)
//   OUTPOST_ENGINE or .cache/dev-server/engine   an installed engine (npm run dev:server installs one)
//   GAME_DATA_DIR or server-data        the folder holding valve/ and cstrike/
// The engine is copied to a temporary folder, so a running dev server is not touched. Set CHECK_LOG to a file path
// to keep the whole server log.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { defaults } from '../src/main/config.ts'
import { plan } from '../src/main/launch.ts'

const OUTPOST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUNDLE = path.join(OUTPOST, 'build', 'amxx-darwin-arm64')
const CHECKS = path.join(BUNDLE, 'checks')
const ENGINE = path.resolve(process.env.OUTPOST_ENGINE ?? path.join(OUTPOST, '..', '..', '.cache', 'dev-server', 'engine'))
const GAME = path.resolve(process.env.GAME_DATA_DIR ?? path.join(OUTPOST, 'server-data'))
const PORT = Number(process.env.CHECK_PORT ?? 27190)
const TIMEOUT = 60_000

/** Reads `[check] loaded|expect|pass|fail` lines into the plugins that loaded and a result per check. */
export function readChecks(log: string): { loaded: string[], expected: string[], passed: string[], failed: Map<string, string> } {
  const loaded: string[] = []
  const expected: string[] = []
  const passed: string[] = []
  const failed = new Map<string, string>()
  for (const line of log.split('\n')) {
    const match = /\[check\] (loaded|expect|pass|fail) ([^:\r]+)(?:: (.*))?/.exec(line)
    if (!match) continue
    const [, kind, name = '', detail = ''] = match
    if (kind === 'loaded') loaded.push(name.trim())
    else if (kind === 'expect') expected.push(name.trim())
    else if (kind === 'pass') passed.push(name.trim())
    else failed.set(name.trim(), detail)
  }
  return { loaded, expected, passed, failed }
}

const missing = [
  [fs.existsSync(CHECKS) && fs.readdirSync(CHECKS).some(file => file.endsWith('.amxx')), 'the AMX Mod X checks (npm run build:amxx)'],
  [fs.existsSync(path.join(ENGINE, 'cstrike', 'dlls')), `an engine at ${ENGINE}`],
  [fs.existsSync(path.join(GAME, 'cstrike', 'liblist.gam')), `game data at ${GAME}`]
].filter(([ok]) => !ok).map(([, what]) => what)

test('AMX Mod X runtime checks pass in a headless server', { skip: missing.length ? `needs ${missing.join(', ')}` : false, timeout: TIMEOUT + 15_000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-checks-'))
  try {
    fs.cpSync(ENGINE, root, { recursive: true, verbatimSymlinks: true,
      filter: source => path.relative(ENGINE, source) !== path.join('cstrike', 'addons') })
    const launch = plan({ ...defaults(), name: 'Outpost checks', map: 'de_dust2', slots: 4, port: PORT, folder: GAME,
      amxx: { enabled: true, plugins: [] } }, root, BUNDLE)

    // Add every check plugin, and every module in the bundle so checks can use them.
    const addons = path.join(root, 'cstrike', 'addons', 'amxmodx')
    const checks = fs.readdirSync(CHECKS).filter(file => file.endsWith('.amxx')).sort()
    for (const file of checks) fs.copyFileSync(path.join(CHECKS, file), path.join(addons, 'plugins', file))
    fs.appendFileSync(path.join(addons, 'configs', 'plugins.ini'), checks.join('\n') + '\n')
    const modules = fs.readdirSync(BUNDLE).filter(file => file.endsWith('_amxx.dylib'))
    for (const file of modules) fs.copyFileSync(path.join(BUNDLE, file), path.join(addons, 'modules', file))
    fs.writeFileSync(path.join(addons, 'configs', 'modules.ini'), modules.map(file => file.replace('_amxx.dylib', '')).join('\n') + '\n')

    const child = spawn(launch.file, launch.args, { ...launch.options, stdio: ['ignore', 'pipe', 'pipe'] })
    let log = ''
    const done = new Promise<void>(resolve => {
      const timer = setTimeout(resolve, TIMEOUT)
      // Checks announce themselves when plugins load. None after 20 seconds means a plugin failed to load.
      const quiet = setTimeout(() => { if (!readChecks(log).expected.length) resolve() }, 20_000)
      const read = (chunk: Buffer) => {
        log += chunk.toString()
        const { expected, passed, failed } = readChecks(log)
        if (expected.length && expected.every(name => passed.includes(name) || failed.has(name))) {
          clearTimeout(timer)
          clearTimeout(quiet)
          resolve()
        }
      }
      child.stdout.on('data', read)
      child.stderr.on('data', read)
      child.on('exit', () => { clearTimeout(timer); clearTimeout(quiet); resolve() })
    })
    await done
    child.kill('SIGKILL')
    if (process.env.CHECK_LOG) fs.writeFileSync(process.env.CHECK_LOG, log)

    const { loaded, expected, passed, failed } = readChecks(log)
    const silent = expected.filter(name => !passed.includes(name) && !failed.has(name))
    const problems = [...[...failed].map(([name, detail]) => `${name}: ${detail}`), ...silent.map(name => `${name}: no result`),
      ...checks.filter(file => !loaded.includes(file)).map(file => `${file}: did not load`)]
    if (!expected.length || problems.length) {
      const errors = log.split('\n').filter(line => /error|fail|\[AMXX\]/i.test(line)).slice(-30).join('\n')
      assert.fail(`${expected.length ? problems.join('\n') : 'no checks ran'}\n--- server log ---\n${errors}`)
    }
    assert.equal(passed.length, expected.length)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
