// Renderer entry for a browser: puts the web API where the desktop preload puts its own, then starts the same renderer.
// Modules run in import order, so window.outpost is set before main.ts reads it.
import './web-install.ts'
import './main.ts'
