// The Docker image carries the engine it was built with. Outpost writes into its engine folder (configs, AMX Mod X, plugin
// data), so the engine lives in the data volume, and the image's copy goes there when the image's engine changes.
import fs from 'node:fs'
import path from 'node:path'

/** A file the image build writes beside its engine, naming what it installed. */
export const STAMP = '.outpost-engine'

const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined)

/** Copies the image's engine into `root` unless it is already there. Files Outpost added to `root` stay. */
export function seedEngine(seed: string, root: string): boolean {
  const stamp = read(path.join(seed, STAMP))
  if (stamp === undefined) throw Error(`The engine in ${seed} has no ${STAMP}.`)
  if (read(path.join(root, STAMP)) === stamp) return false
  // The stamp goes last, so a copy that stops halfway is made again at the next start.
  fs.cpSync(seed, root, {
    recursive: true,
    force: true,
    preserveTimestamps: true,
    filter: source => path.basename(source) !== STAMP
  })
  fs.writeFileSync(path.join(root, STAMP), stamp)
  return true
}
