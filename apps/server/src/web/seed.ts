// The Docker image carries the engine it was built with. Frag16 Server writes into its engine folder (configs, AMX Mod
// X, plugin data), so the engine lives in the data volume, and the image's copy goes there when the image's engine
// changes.
import fs from 'node:fs'
import path from 'node:path'

/** A file the image build writes beside its engine, naming what it installed. */
export const STAMP = '.frag16-engine'
/** The stamp's name before Frag16 Server was renamed from Outpost. */
export const LEGACY_STAMP = '.outpost-engine'

const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined)

/** Copies the image's engine into `root` unless it is already there. Files Frag16 Server added to `root` stay. */
export function seedEngine(seed: string, root: string): boolean {
  const stamp = read(path.join(seed, STAMP))
  if (stamp === undefined) throw Error(`The engine in ${seed} has no ${STAMP}.`)
  // A volume from before the rename has the same engine under the old stamp: no need to copy it again.
  const legacy = path.join(root, LEGACY_STAMP)
  if (fs.existsSync(legacy) && !fs.existsSync(path.join(root, STAMP))) fs.renameSync(legacy, path.join(root, STAMP))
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
