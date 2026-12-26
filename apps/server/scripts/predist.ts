// Runs before `npm run dist`: fresh icons, AMX Mod X where it can be built (Apple Silicon, Linux x64, Windows x64), and
// Frag16's map pack, which every app ships.
import { supported } from '../src/games/cs16/amxx.ts'
import { buildAmxx } from './build-amxx.ts'
import { BUILD_FOLDER, fetchPack } from './fetch-maps.ts'
import { renderIcons } from './icons.ts'

renderIcons()
if (supported) buildAmxx()
await fetchPack(BUILD_FOLDER)
