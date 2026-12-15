// The server only downloads official, stable frag16-maps releases. Build the asset URL here, never from IPC or JSON.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { releaseVersion } from '../../../../packages/protocol/src/releases.ts'
import { checkDigest, MAP_PACK, type PackRelease } from './pack-archive.ts'

const REPO = 'TautvydasDerzinskas/frag16-maps'

export function packRelease(input: unknown): PackRelease {
  const { tag_name, assets, draft, prerelease } = (input ?? {}) as Record<string, unknown>
  const version = typeof tag_name === 'string' && releaseVersion(tag_name)
  if (!version || tag_name !== 'v' + version || draft || prerelease || !Array.isArray(assets))
    throw Error('Could not read the latest map pack release.')
  const name = `frag16-maps-${version}.tar.gz`
  for (const asset of assets as unknown[]) {
    const item = (asset ?? {}) as Record<string, unknown>
    if (item.name !== name) continue
    const { size, digest } = item
    if (
      typeof size !== 'number' ||
      !Number.isSafeInteger(size) ||
      size <= 0 ||
      size > 1024 ** 3 ||
      typeof digest !== 'string' ||
      !/^sha256:[a-f0-9]{64}$/.test(digest)
    )
      break
    const sha256 = digest.slice(7)
    if (version === MAP_PACK.version && (size !== MAP_PACK.size || sha256 !== MAP_PACK.sha256))
      throw Error('The map pack differs from the release this build pins.')
    return { version, size, sha256, url: `https://github.com/${REPO}/releases/download/v${version}/${name}` }
  }
  throw Error(`No verified archive for map pack ${version}.`)
}

export async function latestPack(fetcher: typeof fetch, signal: AbortSignal): Promise<PackRelease> {
  const response = await fetcher(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { 'User-Agent': 'Frag16-Server' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
  })
  if (!response.ok) throw Error(`Checking for map packs failed (HTTP ${response.status}).`)
  return packRelease(await response.json())
}

/** Stream to disk so a refresh doesn't keep a second copy of the pack in a running server's memory. */
export async function downloadPack(
  fetcher: typeof fetch,
  release: PackRelease,
  file: string,
  signal: AbortSignal
): Promise<void> {
  const response = await fetcher(release.url, { signal })
  if (!response.ok || !response.body) throw Error(`Downloading the map pack failed (HTTP ${response.status}).`)
  const hash = createHash('sha256')
  let size = 0
  async function* bytes(body: AsyncIterable<Uint8Array>) {
    for await (const chunk of body) {
      size += chunk.length
      if (size > release.size) throw Error('The map pack exceeds its published size.')
      hash.update(chunk)
      yield chunk
    }
  }
  await pipeline(bytes(response.body), fs.createWriteStream(file, { flags: 'wx' }), { signal })
  checkDigest(size, hash.digest('hex'), release)
}
