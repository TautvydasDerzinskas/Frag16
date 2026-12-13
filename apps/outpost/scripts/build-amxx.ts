// Builds AMX Mod X and its plugins for this machine with native/build.py: npm run build:amxx.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isEntry } from './entry.ts'

/** The command that runs Python 3: Windows installs it as python, without a python3 command. */
export const pythonCommand = (platform: string = process.platform): string =>
  platform === 'win32' ? 'python' : 'python3'

export function buildAmxx(): void {
  execFileSync(pythonCommand(), [fileURLToPath(new URL('../native/build.py', import.meta.url))], { stdio: 'inherit' })
}

if (isEntry(import.meta.url)) buildAmxx()
