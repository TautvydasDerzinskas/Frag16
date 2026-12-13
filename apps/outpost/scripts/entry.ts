// Whether a module is the script Node was started with. `import.meta.main` says this too, but only from Node 24.2,
// and the repo supports every Node 24.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** True when the module at `url` (its `import.meta.url`) is `script`, the path Node was started with. Links count. */
export function isEntry(url: string, script: string | undefined = process.argv[1]): boolean {
  if (!script) return false
  try {
    return fs.realpathSync(fileURLToPath(url)) === fs.realpathSync(path.resolve(script))
  } catch {
    return false
  }
}
