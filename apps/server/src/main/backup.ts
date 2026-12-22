// Frag16's second copy of the files it downloads from GitHub releases, in the Cloudflare R2 bucket frag16-downloads, for
// when GitHub is down, blocked or has lost a file. scripts/backup.ts fills it. Both copies are checked by the pinned size
// and SHA-256, so it needs no more trust than GitHub.
export const BACKUP = 'https://downloads.frag16.com'

/** The backup's address for a file. Folders are never renamed or emptied: released versions download from them. */
export const backupUrl = (folder: string, file: string): string => `${BACKUP}/${folder}/${file}`

/** The backup's folder for a version of the map pack. */
export const packFolder = (version: string): string => `map-pack-${version}`

async function get(url: string, signal?: AbortSignal): Promise<Buffer> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw Error(`HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

/**
 * `file` from the first of `urls` that has it whole: `check` throws for bytes other than the pinned ones. A cancelled
 * download tries no other address. When every address fails, the error says why each did.
 */
export async function downloadFirst(
  file: string,
  urls: readonly string[],
  check: (data: Buffer) => void,
  signal?: AbortSignal
): Promise<Buffer> {
  const failures: string[] = []
  for (const url of urls) {
    try {
      const data = await get(url, signal)
      check(data)
      return data
    } catch (error) {
      if (signal?.aborted) throw error
      failures.push(`${new URL(url).host}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  throw Error(`Cannot download ${file} (${failures.join('; ')}).`)
}
