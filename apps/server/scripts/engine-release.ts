// Prints a name for the engine install-engine.ts would install now on this system: a digest of the SHA-256 digests
// FWGS publishes for its engine and CS module downloads. CI keys its engine cache with it, so a cached engine is used
// until FWGS publishes a new build. Set GITHUB_TOKEN to lift GitHub's limit on anonymous requests.
//   node scripts/engine-release.ts
import { createHash } from 'node:crypto'
import { releaseDigests } from '../src/main/runtime.ts'

const digests = await releaseDigests(process.env.GITHUB_TOKEN || undefined)
console.log(createHash('sha256').update(digests.join('\n')).digest('hex').slice(0, 16))
