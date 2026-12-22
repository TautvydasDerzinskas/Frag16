// Fills the second copy of our downloads (src/main/backup.ts): the R2 bucket frag16-downloads, public at
// downloads.frag16.com. It copies the releases this checkout pins from GitHub, each file checked by the SHA-256 GitHub
// gives, and leaves out what the bucket already has:
//   npm run backup                needs gh, signed in, and Wrangler, signed in to the account that holds frag16.com
//   npm run backup -- --dry-run   lists what is missing, and uploads nothing
// pin:engine and pin:sources run this for their new release. Run it by hand after pinning a new map pack, or when an
// upload failed. The bucket is locked, so nothing in it can be changed or deleted.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { backupUrl, packFolder } from '../src/main/backup.ts'
import { ENGINE_PIN, type PinnedFile } from '../src/main/engine-pin.ts'
import { MAP_PACK } from '../src/main/pack-archive.ts'
import { isEntry } from './entry.ts'
import { pinned } from './pinned.ts'

const BUCKET = 'frag16-downloads'
/** Zombie Plague's archives, which native/zombie.py downloads. */
const ZOMBIE_PLAGUE = 'zombie-plague-5.0.8'
/** Wrangler is a dependency of the registry's workspace. */
const WRANGLER_HOME = path.join(import.meta.dirname, '../../registry')

export interface Release {
  /** The GitHub repository and tag it is copied from. */
  repository: string
  tag: string
  /** Its folder in the bucket. */
  folder: string
}

export interface Asset extends PinnedFile {
  name: string
}

export const engineRelease = (tag: string): Release => ({ repository: 'TautvydasDerzinskas/Frag16', tag, folder: tag })

export const sourcesRelease = (tag: string): Release => ({
  repository: 'TautvydasDerzinskas/frag16-other-assets',
  tag,
  folder: tag
})

export const packRelease = (version: string): Release => ({
  repository: 'TautvydasDerzinskas/frag16-maps',
  tag: 'v' + version,
  folder: packFolder(version)
})

/** The files of a release, from what `gh release view --json assets` prints. */
export function parseAssets(json: string): Asset[] {
  const { assets } = JSON.parse(json) as { assets: { name: string; size: number; digest?: string | null }[] }
  return assets.map(({ name, size, digest }) => {
    if (!digest?.startsWith('sha256:')) throw Error(`GitHub gives no SHA-256 for ${name}.`)
    return { name, size, sha256: digest.slice(7) }
  })
}

/** What moves files, apart from the choice of which: tests give their own. */
export interface Steps {
  assets: (release: Release) => Asset[]
  /** The size of a file in the bucket, or null without one. */
  stored: (url: string) => Promise<number | null>
  download: (release: Release, name: string, folder: string) => void
  upload: (key: string, file: string) => void
}

const steps: Steps = {
  assets: ({ repository, tag }) =>
    parseAssets(
      execFileSync('gh', ['release', 'view', tag, '-R', repository, '--json', 'assets'], { encoding: 'utf8' })
    ),
  stored: async url => {
    // The query keeps Cloudflare's cache from answering with a "not found" from before the upload.
    const response = await fetch(`${url}?check=${Date.now()}`, { headers: { Range: 'bytes=0-0' } })
    await response.body?.cancel()
    if (response.status === 404) return null
    const size = Number(response.headers.get('content-range')?.split('/')[1])
    if (response.status !== 206 || !size) throw Error(`Cannot check ${url} (HTTP ${response.status}).`)
    return size
  },
  download: ({ repository, tag }, name, folder) => {
    execFileSync('gh', ['release', 'download', tag, '-R', repository, '-p', name, '-D', folder], { stdio: 'inherit' })
  },
  upload: (key, file) => {
    const options = ['--file', file, '--content-type', 'application/octet-stream', '--remote']
    execFileSync('npx', ['--no-install', 'wrangler', 'r2', 'object', 'put', `${BUCKET}/${key}`, ...options], {
      cwd: WRANGLER_HOME,
      stdio: 'inherit',
      // npx is a .cmd file on Windows, which only a shell runs.
      shell: process.platform === 'win32'
    })
  }
}

/** Copies the files of `release` that the bucket lacks. Returns their names. */
export async function backUp(release: Release, dryRun = false, { assets, stored, download, upload } = steps) {
  const copied: string[] = []
  for (const { name, size, sha256 } of assets(release)) {
    const url = backupUrl(release.folder, name)
    const present = await stored(url)
    if (present !== null) {
      if (present !== size) throw Error(`${url} is ${present} bytes, not the ${size} on GitHub.`)
      continue
    }
    copied.push(name)
    if (dryRun) continue
    // One file at a time, so the disk needs room for the largest only.
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-backup-'))
    try {
      const file = path.join(work, name)
      download(release, name, work)
      if (pinned(file).sha256 !== sha256) throw Error(`${name} does not match its SHA-256 on GitHub.`)
      upload(`${release.folder}/${name}`, file)
    } finally {
      fs.rmSync(work, { recursive: true, force: true })
    }
    if ((await stored(url)) !== size) throw Error(`${url} is not there after its upload.`)
  }
  return copied
}

/** For the pin scripts: the release is on GitHub and pinned by now, so a failed copy must not look like a failed pin. */
export async function backUpPinned(release: Release): Promise<void> {
  console.log(`Copying ${release.tag} to the backup…`)
  try {
    await backUp(release)
  } catch (error) {
    console.error(error)
    console.error('The pin is done, but its backup is not complete. Finish it with: npm run backup')
    process.exitCode = 1
  }
}

/** Every release this checkout downloads from. */
export function pinnedReleases(): Release[] {
  const pins = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../native/sources.json'), 'utf8')) as {
    release: string
  }
  return [
    engineRelease(ENGINE_PIN.release),
    packRelease(MAP_PACK.version),
    sourcesRelease(pins.release),
    sourcesRelease(ZOMBIE_PLAGUE)
  ]
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean' } } })
  for (const release of pinnedReleases()) {
    const names = await backUp(release, values['dry-run'])
    const what = values['dry-run'] ? 'lacks' : 'received'
    console.log(names.length ? `${release.folder} ${what} ${names.join(', ')}.` : `${release.folder} is complete.`)
  }
}

if (isEntry(import.meta.url)) await main()
