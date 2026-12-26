// Puts the browser's API where the desktop preload puts its own. The page's entry imports it before the parts that read
// it; modules run in import order.
import { webApi } from '../web-api.ts'

window.frag16 = webApi
