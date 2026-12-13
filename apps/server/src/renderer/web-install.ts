// Installs the browser's API as window.frag16; web.ts imports this before the renderer.
import { webApi } from './web-api.ts'

window.frag16 = webApi
