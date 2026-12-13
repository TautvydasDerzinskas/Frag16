// Installs the browser's API as window.outpost; web.ts imports this before the renderer.
import { webApi } from './web-api.ts'

window.outpost = webApi
