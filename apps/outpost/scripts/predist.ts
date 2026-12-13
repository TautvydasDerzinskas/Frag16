// Runs before `npm run dist`: fresh icons, then AMX Mod X where it can be built (Apple Silicon, Linux x64).
import { execFileSync } from 'node:child_process'
import { supported } from '../src/main/amxx.ts'
import { renderIcons } from './icons.ts'

renderIcons()
if (supported) {
  execFileSync('python3', ['native/build.py'], { stdio: 'inherit' })
}
