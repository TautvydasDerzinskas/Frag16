import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'

// The title bar's mark on festive days (src/renderer/festive.ts, packages/theme/src/festive): what the page and the
// build have to give it. What it draws and when is tested with the theme.
const app = path.resolve(import.meta.dirname, '..')
const html = fs.readFileSync(path.join(app, 'src/renderer/index.html'), 'utf8')

test("the title bar's mark sits in the host the festive script dresses, at the size the dressed one keeps", () => {
  assert.match(
    html,
    /<span class="festive-host" id="brandMark"><img src="mark.svg" width="26" height="26" alt=""><\/span>/
  )
})

test('the festive script runs straight after the title bar, before the first paint', () => {
  const header = html.indexOf('</header>')
  // A plain script: deferred, async or a module, it could run after the plain mark was painted.
  const script = html.indexOf('<script src="festive.js"></script>')
  assert.ok(header > 0 && script > header, 'after the title bar')
  assert.equal(
    html
      .slice(header, script)
      .replace(/<!--[\s\S]*?-->/g, '')
      .trim(),
    '</header>'
  )
})

test("the page policy lets the Docker page's tab icon be the day's mark", () => {
  const images = html.match(/img-src ([^;"]+)/)?.[1]?.split(' ') ?? []
  assert.ok(images.includes('data:'), 'img-src allows data: images')
})

test('the festive script bundles on its own from the shared theme, with nothing left to load', async () => {
  const result = await build({
    entryPoints: [path.join(app, 'src/renderer/festive.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    logLevel: 'silent'
  })
  const code = result.outputFiles[0]?.text ?? ''
  assert.match(code, /festive-card/)
  assert.doesNotMatch(code, /\brequire\(|\bimport\(/)
})

test("the festive mark takes the pointer from the window's drag region, so its card opens", async () => {
  const sass = await import('sass')
  const css = sass.compile(path.join(app, 'src/renderer/styles/app.scss'), {
    loadPaths: [path.join(app, 'node_modules')],
    style: 'compressed'
  }).css
  assert.match(css, /\.titlebar \.festive-host\{-webkit-app-region:no-drag\}/)
  assert.match(css, /\.festive-card\{/)
  assert.match(css, /\.win\{[^}]*-webkit-app-region:no-drag/, 'and so does a window over the title bar')
})
