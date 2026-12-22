import { execFile as execFileCallback } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import type { LogLevel } from '../shared/types.ts'
import { backupUrl, downloadFirst } from './backup.ts'
import { ENGINE_PIN, ENGINE_RELEASES, type EnginePin } from './engine-pin.ts'
import { replaceFiles } from './replace-files.ts'

const execFile = promisify(execFileCallback)
type Build = readonly [engine: string, client: string, binary: string, gameLibrary: string]

// Only the engine and game logic are installed here. Maps and other game data
// stay in a separate, read-only search path supplied by the host.
export const builds: Readonly<Record<string, Build>> = {
  'darwin-arm64': ['xash3d-fwgs-apple-arm64.tar.xz', 'CS16Client-macOS-arm64.zip', 'xash3d', 'cs_arm64.dylib'],
  'darwin-x64': ['xash3d-fwgs-apple-amd64.tar.xz', 'CS16Client-macOS-x86_64.zip', 'xash3d', 'cs_amd64.dylib'],
  'linux-x64': ['xashds-linux-amd64.tar.gz', 'CS16Client-Linux-x86_64.tar.gz', 'xash', 'cs_amd64.so'],
  'win32-x64': ['xash3d-fwgs-win32-amd64.7z', 'CS16Client-Windows-x64.zip', 'xash3d.exe', 'mp_amd64.dll']
}
export const build: Build | undefined = builds[process.platform + '-' + process.arch]

/** The file in an engine folder that names the engine release it came from. */
export const RELEASE_FILE = '.frag16-engine-release'

export function installed(root: string): boolean {
  return (
    !!build && fs.existsSync(path.join(root, build[2])) && fs.existsSync(path.join(root, 'cstrike', 'dlls', build[3]))
  )
}

/** YaPB, which FWGS ships beside each game library in the CS module download: yapb_arm64.dylib, yapb_amd64.so… */
export const botLibrary = (gameLibrary: string): string => gameLibrary.replace(/^(cs|mp)_/, 'yapb_')

/** Where YaPB is in an engine folder, relative to the game folder, or undefined on a platform without a build. */
export const botPath: string | undefined = build && 'dlls/' + botLibrary(build[3])

export function botsInstalled(root: string): boolean {
  return !!botPath && fs.existsSync(path.join(root, 'cstrike', botPath))
}

/** The files the engine needs from the CS module download. */
export function clientFiles(gameLibrary: string): string[] {
  return ['cstrike/dlls/' + gameLibrary, 'cstrike/cl_dlls/' + gameLibrary.replace(/^(cs|mp)/, 'client')]
}

/**
 * Downloads a pinned file from Frag16's engine release, or else from its backup. A file other than the one pinned is
 * refused.
 */
async function download(file: string, engine: EnginePin, signal?: AbortSignal): Promise<Buffer> {
  const pin = engine.files[file]
  if (!pin) throw Error(`${file} is not in the pinned engine release.`)
  const urls = [`${ENGINE_RELEASES}/${engine.release}/${file}`, backupUrl(engine.release, file)]
  const check = (data: Buffer) => {
    if (data.length !== pin.size || createHash('sha256').update(data).digest('hex') !== pin.sha256)
      throw Error('download verification failed')
  }
  return downloadFirst(file, urls, check, signal)
}

type Log = (message: string, level?: LogLevel) => void

/** The system's tar, which unpacks .tar.gz, .tar.xz and .zip: Windows ships bsdtar in System32. */
export const tar =
  process.platform === 'win32'
    ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : '/usr/bin/tar'

/**
 * Downloads one file of the engine release, `label` in the log, into `temp` and extracts `members` of it (all of it when
 * empty) into `target`.
 */
async function fetchAndExtract(
  label: string,
  name: string,
  temp: string,
  target: string,
  members: string[],
  log: Log,
  engine: EnginePin,
  signal?: AbortSignal
): Promise<void> {
  log(`Downloading and verifying ${label}…`)
  const file = path.join(temp, name)
  await fs.promises.writeFile(file, await download(name, engine, signal))
  await execFile(tar, ['-xf', file, '-C', target, ...members], { signal, windowsHide: true })
}

/**
 * Extracts YaPB on its own, so a download without it still installs the engine, with bots unavailable. A failed
 * extraction (a full disk, say) leaves no part of the library, which would count as installed.
 */
export async function extractBots(file: string, target: string, log: Log, signal?: AbortSignal): Promise<void> {
  if (!build || !botPath) return
  try {
    await execFile(tar, ['-xf', file, '-C', target, 'cstrike/' + botPath], { signal, windowsHide: true })
  } catch (error) {
    await fs.promises.rm(path.join(target, 'cstrike', botPath), { force: true })
    if (signal?.aborted) throw error
    log('This CS module download has no YaPB, so bots are unavailable.', 'error')
  }
}

/** Downloads the pinned engine, CS server module and YaPB into the folder `target`, using `temp` for the downloads. */
async function unpack(temp: string, target: string, log: Log, engine: EnginePin, signal?: AbortSignal): Promise<void> {
  if (!build) throw Error('This OS or CPU is not supported yet.')
  await fs.promises.mkdir(target)
  await fetchAndExtract(
    'Xash3D FWGS',
    build[0],
    temp,
    target,
    process.platform === 'linux' ? ['--strip-components=1'] : [],
    log,
    engine,
    signal
  )
  await fetchAndExtract('the CS server module', build[1], temp, target, clientFiles(build[3]), log, engine, signal)
  await extractBots(path.join(temp, build[1]), target, log, signal)
  if (!installed(target)) throw Error('Missing engine files after extraction.')
}

/** Installs the engine, CS server module and YaPB into `root`: the builds engine-pin.ts pins. */
export async function install(root: string, log: Log, signal?: AbortSignal, engine = ENGINE_PIN): Promise<void> {
  if (!build) throw Error('This OS or CPU is not supported yet.')
  const temp = await fs.promises.mkdtemp(root + '-install-')
  const target = path.join(temp, 'files')
  try {
    await unpack(temp, target, log, engine, signal)
    await fs.promises.writeFile(path.join(target, RELEASE_FILE), engine.release + '\n')
    await fs.promises.rename(target, root)
    log(
      botsInstalled(root)
        ? 'Xash3D, the CS server module and YaPB bots installed.'
        : 'Xash3D and CS server module installed.',
      'success'
    )
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true })
  }
}

/**
 * Whether the engine in `root` is another build than the pinned one. Engines installed before Frag16 Server pinned
 * its builds don't say which they are, so they count as outdated.
 */
export function outdated(root: string, engine = ENGINE_PIN): boolean {
  if (!installed(root)) return false
  try {
    return fs.readFileSync(path.join(root, RELEASE_FILE), 'utf8').trim() !== engine.release
  } catch {
    return true
  }
}

/**
 * Replaces the engine, CS server module and YaPB in `root` with the pinned builds, while no server runs from it. What
 * Frag16 Server and its plugins keep there (settings, admins, rankings) stays, and so does the old engine when the
 * download or the swap fails.
 */
export async function updateEngine(root: string, log: Log, signal?: AbortSignal, engine = ENGINE_PIN): Promise<void> {
  if (!installed(root)) throw Error('Install the engine first.')
  const temp = await fs.promises.mkdtemp(root + '-update-')
  const target = path.join(temp, 'files')
  try {
    await unpack(temp, target, log, engine, signal)
    signal?.throwIfAborted()
    await replaceFiles(target, root, path.join(temp, 'old'))
    // Last, so an update cut short is offered again.
    await fs.promises.writeFile(path.join(root, RELEASE_FILE), engine.release + '\n')
    log('Engine updated.', 'success')
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true })
  }
}

/** Adds YaPB to an engine installed before Frag16 Server shipped bots, from the same CS module download. */
export async function installBots(root: string, log: Log, signal?: AbortSignal, engine = ENGINE_PIN): Promise<void> {
  if (!build || !botPath) throw Error('This OS or CPU is not supported yet.')
  if (!installed(root)) throw Error('Install the engine first.')
  const temp = await fs.promises.mkdtemp(root + '-bots-')
  try {
    log('Downloading and verifying the CS server module…')
    const file = path.join(temp, build[1])
    await fs.promises.writeFile(file, await download(build[1], engine, signal))
    await execFile(tar, ['-xf', file, '-C', temp, 'cstrike/' + botPath], { signal, windowsHide: true })
    await fs.promises.rename(path.join(temp, 'cstrike', botPath), path.join(root, 'cstrike', botPath))
    log('YaPB bots installed.', 'success')
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true })
  }
}
