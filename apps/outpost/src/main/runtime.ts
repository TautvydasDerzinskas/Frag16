import { execFile as execFileCallback } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import type { LogLevel } from '../shared/types.ts'

const execFile = promisify(execFileCallback)
type Build = readonly [engine: string, client: string, binary: string, gameLibrary: string]

// Only the engine and game logic are installed here. Maps and other game data
// stay in a separate, read-only search path supplied by the host.
const builds: Record<string, Build> = {
  'darwin-arm64': ['xash3d-fwgs-apple-arm64.tar.xz', 'CS16Client-macOS-arm64.zip', 'xash3d', 'cs_arm64.dylib'],
  'darwin-x64': ['xash3d-fwgs-apple-amd64.tar.xz', 'CS16Client-macOS-x86_64.zip', 'xash3d', 'cs_amd64.dylib'],
  'linux-x64': ['xashds-linux-amd64.tar.gz', 'CS16Client-Linux-x86_64.tar.gz', 'xash', 'cs_amd64.so'],
  'win32-x64': ['xash3d-fwgs-win32-amd64.7z', 'CS16Client-Windows-x64.zip', 'xash3d.exe', 'mp_amd64.dll']
}
export const build: Build | undefined = builds[process.platform + '-' + process.arch]

export function installed(root: string): boolean {
  return !!build && fs.existsSync(path.join(root, build[2])) &&
    fs.existsSync(path.join(root, 'cstrike', 'dlls', build[3]))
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

async function download(repo: string, file: string, signal?: AbortSignal): Promise<Buffer> {
  const base = 'https://github.com/FWGS/' + repo + '/releases/download/continuous/'
  const metadata = await fetch('https://api.github.com/repos/FWGS/' + repo + '/releases/tags/continuous', { signal })
  if (!metadata.ok) throw Error(`Cannot read FWGS releases (HTTP ${metadata.status}).`)
  const release = (await metadata.json()) as { assets: { name: string; digest?: string; size: number }[] }
  const asset = release.assets.find(item => item.name === file)
  if (!asset?.digest || asset.size > 120e6) throw Error(`No verified release found for ${file}.`)
  const response = await fetch(base + file, { signal })
  if (!response.ok) throw Error(`Cannot download ${file} (HTTP ${response.status}).`)
  const data = Buffer.from(await response.arrayBuffer())
  if ('sha256:' + createHash('sha256').update(data).digest('hex') !== asset.digest) {
    throw Error(`Download verification failed for ${file}. Try again.`)
  }
  return data
}

type Log = (message: string, level?: LogLevel) => void

const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : '/usr/bin/tar'

/** Downloads one FWGS release file into `temp` and extracts `members` of it (all of it when empty) into `target`. */
async function fetchAndExtract(repo: string, name: string, temp: string, target: string, members: string[], log: Log,
  signal?: AbortSignal): Promise<void> {
  log('Downloading and verifying FWGS/' + repo + '…')
  const file = path.join(temp, name)
  await fs.promises.writeFile(file, await download(repo, name, signal))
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

export async function install(root: string, log: Log, signal?: AbortSignal): Promise<void> {
  if (!build) throw Error('This OS or CPU is not supported yet.')
  const temp = await fs.promises.mkdtemp(root + '-install-')
  const target = path.join(temp, 'files')
  try {
    await fs.promises.mkdir(target)
    await fetchAndExtract('xash3d-fwgs', build[0], temp, target, process.platform === 'linux' ? ['--strip-components=1'] : [],
      log, signal)
    await fetchAndExtract('cs16-client', build[1], temp, target, clientFiles(build[3]), log, signal)
    await extractBots(path.join(temp, build[1]), target, log, signal)
    if (!installed(target)) throw Error('Missing engine files after extraction.')
    await fs.promises.rename(target, root)
    log(botsInstalled(root) ? 'Xash3D, the CS server module and YaPB bots installed.' : 'Xash3D and CS server module installed.',
      'success')
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true })
  }
}

/** Adds YaPB to an engine installed before Outpost shipped bots, from the same CS module download. */
export async function installBots(root: string, log: Log, signal?: AbortSignal): Promise<void> {
  if (!build || !botPath) throw Error('This OS or CPU is not supported yet.')
  if (!installed(root)) throw Error('Install the engine first.')
  const temp = await fs.promises.mkdtemp(root + '-bots-')
  try {
    log('Downloading and verifying FWGS/cs16-client…')
    const file = path.join(temp, build[1])
    await fs.promises.writeFile(file, await download('cs16-client', build[1], signal))
    await execFile(tar, ['-xf', file, '-C', temp, 'cstrike/' + botPath], { signal, windowsHide: true })
    await fs.promises.rename(path.join(temp, 'cstrike', botPath), path.join(root, 'cstrike', botPath))
    log('YaPB bots installed.', 'success')
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true })
  }
}

