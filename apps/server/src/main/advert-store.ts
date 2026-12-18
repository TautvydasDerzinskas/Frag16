// The advertisement pictures a host uploaded, stored by content so servers share them: <dir>/<sha256>.spr. A copied
// server profile keeps its picture, and a picture no server uses any more is removed when settings are saved.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { PICTURE_HASH } from '../shared/advert-picture.ts'
import { readSprite } from '../shared/sprite.ts'

export type AdvertStore = {
  /** Whether a picture with this hash is stored. */
  has(hash: string): boolean
  /** The picture's sprite file, or undefined when it isn't stored or isn't a sprite. */
  read(hash: string): Uint8Array | undefined
  /** Stores a sprite file and returns its hash. Storing the same one again changes nothing. */
  save(bytes: Uint8Array): string
  /** Removes every picture that `used` doesn't list. Pictures are never removed while `used` throws. */
  clean(): void
}

export const hashOf = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

export function createAdvertStore(dir: string, used: () => Iterable<string | undefined>): AdvertStore {
  const file = (hash: string) => path.join(dir, hash + '.spr')
  const read = (hash: string): Uint8Array | undefined => {
    if (!PICTURE_HASH.test(hash)) return undefined
    try {
      const bytes = fs.readFileSync(file(hash))
      readSprite(bytes)
      return new Uint8Array(bytes)
    } catch {
      return undefined
    }
  }
  return {
    has: hash => read(hash) !== undefined,
    read,
    save(bytes) {
      readSprite(bytes)
      const hash = hashOf(bytes)
      if (read(hash)) return hash
      fs.mkdirSync(dir, { recursive: true })
      const temporary = file(hash) + '.tmp'
      fs.writeFileSync(temporary, bytes)
      fs.renameSync(temporary, file(hash))
      return hash
    },
    clean() {
      if (!fs.existsSync(dir)) return
      const keep = new Set(used())
      for (const name of fs.readdirSync(dir)) {
        const hash = name.replace(/\.(spr|tmp)$/, '')
        if (name.endsWith('.spr') && PICTURE_HASH.test(hash) && keep.has(hash)) continue
        if (PICTURE_HASH.test(hash)) fs.rmSync(path.join(dir, name), { force: true })
      }
    }
  }
}
