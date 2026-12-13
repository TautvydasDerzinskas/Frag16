// Runs the Docker image the way a host would and checks it end to end. SteamCMD runs. With no game data, the page
// offers the download and the server would be listed. With game data in the volume (and unlisted, for a check), a
// server started from the page's API answers queries with AMX Mod X loaded, stops cleanly, and the container stops on
// SIGTERM. CI runs it on the image it built.
//   node tests/docker-smoke.ts <image> <folder holding valve and cstrike>
import assert from 'node:assert/strict'
import { execFile as execFileCallback } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { query } from '../src/main/query.ts'
import type { Snapshot } from '../src/shared/types.ts'

const execFile = promisify(execFileCallback)
const [image, game] = process.argv.slice(2)
if (!image || !game) throw Error('Usage: node tests/docker-smoke.ts <image> <game data folder>')
const WEB = 18080
const PORT = 27015

const docker = async (...args: string[]) =>
  (await execFile('docker', args, { maxBuffer: 64 * 1024 * 1024 })).stdout.trim()

/** Waits until `check` returns something, polling each second, or fails saying what it waited for. */
async function until<T>(what: string, seconds: number, check: () => Promise<T | false | undefined>): Promise<T> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await delay(1000)) {
    const value = await check().catch(() => undefined)
    if (value !== undefined && value !== false) return value
  }
  throw Error(`Timed out after ${seconds} s waiting for ${what}.`)
}

/** Calls the page's API as a program would: no browser, so no cross-site headers. */
async function call<T>(name: string, arg?: unknown): Promise<T> {
  const response = await fetch(`http://127.0.0.1:${WEB}/api/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ arg })
  })
  const { result, error } = (await response.json()) as { result?: T; error?: string }
  if (error) throw Error(`${name}: ${error}`)
  return result as T
}

/** A data volume the container's user (uid 1000) can write, with the game data in it or not. */
function volume(withGame: boolean): string {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-docker-'))
  if (withGame) fs.cpSync(game!, path.join(data, 'game'), { recursive: true })
  fs.chmodSync(data, 0o777)
  return data
}

/** Starts a container on `data`, runs `checks`, and always removes it, printing its log when something failed. */
async function container(name: string, data: string, env: string[], checks: () => Promise<void>): Promise<void> {
  await docker('rm', '-f', name).catch(() => {})
  await docker(
    'run',
    '-d',
    '--name',
    name,
    '-p',
    `127.0.0.1:${WEB}:8080`,
    '-p',
    `127.0.0.1:${PORT}:${PORT}/udp`,
    '-v',
    `${data}:/data`,
    ...env.flatMap(value => ['-e', value]),
    image!
  )
  try {
    await until('the page', 60, async () => (await fetch(`http://127.0.0.1:${WEB}/`)).ok)
    await checks()
  } catch (error) {
    console.error(await docker('logs', name).catch(() => ''))
    throw error
  } finally {
    await docker('rm', '-f', name).catch(() => {})
  }
}

async function main(): Promise<void> {
  // SteamCMD is a 32-bit program: it runs only if the image has its libraries. The image build already updated it, but
  // each run still asks Steam for updates, which sometimes fails on the first try.
  for (let attempt = 1; ; attempt++) {
    try {
      await docker('run', '--rm', '--entrypoint', '/opt/steamcmd/steamcmd.sh', image!, '+quit')
      break
    } catch (error) {
      if (attempt === 3) throw error
      console.log(`SteamCMD failed (attempt ${attempt} of 3), trying again.`)
      await delay(10_000)
    }
  }
  console.log('SteamCMD runs.')

  await container('outpost-smoke-empty', volume(false), [], async () => {
    const snapshot = await call<Snapshot>('snapshot')
    assert.deepEqual(snapshot.gameData, { found: false, steam: true, downloading: false })
    assert.equal(snapshot.installed, true, "the image's engine was copied into the volume")
    assert.equal(snapshot.settings.listed, true, 'a container lists its server by default')
    console.log('Without game data, the page offers the download.')
  })

  // A check run has no place on the public server lists.
  await container('outpost-smoke', volume(true), ['OUTPOST_LISTED=0'], async () => {
    const snapshot = await call<Snapshot>('snapshot')
    assert.equal(snapshot.settings.listed, false)
    assert.equal(snapshot.gameData.found, true)
    assert.equal(snapshot.amxxAvailable, true)
    await call('start')
    await until(
      'the server to come online',
      90,
      async () => (await call<Snapshot>('snapshot')).state.status === 'Online'
    )
    const info = await until('an answer to a query', 30, () => query(PORT))
    assert.equal(info.name, snapshot.settings.name)
    const { logs } = await call<Snapshot>('snapshot')
    assert.ok(
      logs.some(entry => entry.message.includes('AMX Mod X core loaded')),
      'AMX Mod X loads'
    )
    console.log(`Online: ${info.name} on ${info.map}, AMX Mod X loaded.`)
    await call('stop')
    await until('the server to stop', 20, async () => (await call<Snapshot>('snapshot')).state.status === 'Offline')
    await call('start')
    await until(
      'the server to come online again',
      90,
      async () => (await call<Snapshot>('snapshot')).state.status === 'Online'
    )
    // Docker's stop sends SIGTERM: Outpost stops the server and exits well inside the 10 seconds before SIGKILL.
    const started = Date.now()
    await docker('stop', 'outpost-smoke')
    assert.equal(await docker('inspect', '-f', '{{.State.ExitCode}}', 'outpost-smoke'), '0')
    assert.ok(Date.now() - started < 9000, 'the container stopped before Docker had to kill it')
    console.log('The container stops cleanly on SIGTERM.')
  })
  console.log('Docker image checks passed.')
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
