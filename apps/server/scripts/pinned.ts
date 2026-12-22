import { createHash } from 'node:crypto'
import fs from 'node:fs'
import type { PinnedFile } from '../src/main/engine-pin.ts'

/** The size and SHA-256 a pin gives for `file`. */
export function pinned(file: string): PinnedFile {
  const data = fs.readFileSync(file)
  return { size: data.length, sha256: createHash('sha256').update(data).digest('hex') }
}
