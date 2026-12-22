// Replaces files in a folder that holds others' files too, all of them or none.
import fs from 'node:fs'
import path from 'node:path'

/** Every file and link under `root`, relative to it. Folders are left out. */
async function filesIn(root: string): Promise<string[]> {
  const entries = await fs.promises.readdir(root, { recursive: true, withFileTypes: true })
  return entries
    .filter(entry => !entry.isDirectory())
    .map(entry => path.relative(root, path.join(entry.parentPath, entry.name)))
}

/** Whether something is at `file`, a broken link included. */
const present = (file: string): Promise<boolean> =>
  fs.promises.lstat(file).then(
    () => true,
    () => false
  )

/**
 * Moves every file under `from` over its namesake under `to`, and leaves the other files there alone. Copies of the
 * files it replaces go in `backup` first, so a full disk changes nothing, and they return if a move fails (Windows
 * refuses to replace a library in use). All three folders must be on one disk. Moving, not writing over, also gives
 * macOS a new file to check the signature of: it kills a program whose file changed under it.
 */
export async function replaceFiles(from: string, to: string, backup: string): Promise<void> {
  const files = await filesIn(from)
  const replaced = new Set<string>()
  for (const file of files) {
    if (!(await present(path.join(to, file)))) continue
    await fs.promises.mkdir(path.dirname(path.join(backup, file)), { recursive: true })
    await fs.promises.cp(path.join(to, file), path.join(backup, file), {
      verbatimSymlinks: true,
      preserveTimestamps: true
    })
    replaced.add(file)
  }
  const moved: string[] = []
  try {
    for (const file of files) {
      await fs.promises.mkdir(path.dirname(path.join(to, file)), { recursive: true })
      await fs.promises.rename(path.join(from, file), path.join(to, file))
      moved.push(file)
    }
  } catch (error) {
    // Each file on its own: one that can't return doesn't keep the rest from it.
    await Promise.allSettled(
      moved.map(file =>
        replaced.has(file)
          ? fs.promises.rename(path.join(backup, file), path.join(to, file))
          : fs.promises.rm(path.join(to, file), { force: true })
      )
    )
    throw error
  }
}
