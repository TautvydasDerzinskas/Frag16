// Prints a name for the engine install-engine.ts would install now on this system: a digest of the SHA-256 digests
// FWGS publishes for its engine and CS module downloads. CI keys its engine cache with it, so a cached engine is used
// until FWGS publishes a new build. Set GITHUB_TOKEN to lift GitHub's limit on anonymous requests.
// If a release is incomplete, print 'unavailable' so CI can restore a compatible, stamped engine.
//   node scripts/engine-release.ts
//   node scripts/engine-release.ts --check <restored-folder>
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { botsInstalled, build, installed, releaseDigests } from '../src/main/runtime.ts'
import { STAMP } from '../src/web/seed.ts'
import { isEntry } from './entry.ts'
import { engineDigest } from './install-engine.ts'

export async function releaseKey(token?: string): Promise<string> {
  try {
    const digests = await releaseDigests(token)
    return createHash('sha256').update(digests.join('\n')).digest('hex').slice(0, 16)
  } catch (error) {
    // The rolling release can be visible before its archives are uploaded. Only this metadata
    // failure permits a cache-only restore. Download and digest failures still stop the build.
    if (
      error instanceof Error &&
      build?.slice(0, 2).some(file => error.message === `No verified release found for ${file}.`)
    )
      return 'unavailable'
    throw error
  }
}

/** Check the whole restored tree against the stamp written after verified installation. */
export function checkCachedEngine(root: string) {
  if (!installed(root) || !botsInstalled(root))
    throw Error('No complete cached engine for this platform and installer.')
  const stamp = fs.readFileSync(path.join(root, STAMP), 'utf8').trim()
  if (engineDigest(root) !== stamp) throw Error('The cached engine does not match its installation stamp.')
}

if (isEntry(import.meta.url)) {
  if (process.argv[2] === '--check') {
    const root = process.argv[3]
    if (!root) throw Error('Expected the cached engine folder.')
    checkCachedEngine(root)
  } else console.log(await releaseKey(process.env.GITHUB_TOKEN || undefined))
}
