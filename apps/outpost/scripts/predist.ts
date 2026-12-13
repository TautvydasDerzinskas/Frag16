// Runs before `npm run dist`: fresh icons, then AMX Mod X where it can be built (Apple Silicon).
import { execFileSync } from 'node:child_process'
import { renderIcons } from './icons.ts'

renderIcons()
if (process.platform === 'darwin' && process.arch === 'arm64') {
  execFileSync('python3', ['native/build.py'], { stdio: 'inherit' })
}
