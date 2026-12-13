// Runs before `npm run dist`: fresh icons, then AMX Mod X where it can be built (Apple Silicon, Linux x64, Windows x64).
import { supported } from '../src/main/amxx.ts'
import { buildAmxx } from './build-amxx.ts'
import { renderIcons } from './icons.ts'

renderIcons()
if (supported) buildAmxx()
