// Installs the engine, CS server module and YaPB into a folder and stamps it, for the Docker image. At start the image
// copies the engine into its data volume when the stamp there differs (src/web/seed.ts). CI sets GITHUB_TOKEN, which
// lifts GitHub's limit on anonymous requests from its shared addresses.
//   node scripts/install-engine.ts /opt/frag16-server/engine-v1
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { install, installed } from '../src/main/runtime.ts'
import { STAMP } from '../src/web/seed.ts'
import { isEntry } from './entry.ts'

/** A digest of every file under `root`, by path and contents, so the stamp changes whenever the engine does. */
export function engineDigest(root: string): string {
  const hash = createHash('sha256')
  const files = fs
    .readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .filter(file => file !== STAMP)
    .sort()
  for (const file of files)
    hash
      .update(file)
      .update('\0')
      .update(fs.readFileSync(path.join(root, file)))
      .update('\0')
  return hash.digest('hex')
}

if (isEntry(import.meta.url)) {
  const root = process.argv[2]
  if (!root) throw Error('Usage: node scripts/install-engine.ts <folder>')
  // The install unpacks beside its folder, so the parent must exist.
  fs.mkdirSync(path.dirname(path.resolve(root)), { recursive: true })
  await install(path.resolve(root), message => console.log(message), undefined, process.env.GITHUB_TOKEN || undefined)
  if (!installed(root)) throw Error(`No engine in ${root} after installing.`)
  fs.writeFileSync(path.join(root, STAMP), engineDigest(root) + '\n')
  console.log(`Stamped ${root}.`)
}
