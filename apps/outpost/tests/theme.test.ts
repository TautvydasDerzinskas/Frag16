import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
// The shared theme, Outpost's styles and the website's (its in-game screens, under components/game, keep one dark look
// over the game and are checked by their own tests).
const FOLDERS = ['packages/theme/scss', 'apps/outpost/src/renderer/styles', 'apps/web/app', 'apps/web/components']

test('styles take every colour from the theme tokens', () => {
  const literals: string[] = []
  for (const folder of FOLDERS) {
    for (const file of fs.readdirSync(path.join(ROOT, folder)).filter(name => name.endsWith('.scss'))) {
      // The token layer is where colours are defined.
      if (file === '_tokens.scss') continue
      const lines = fs.readFileSync(path.join(ROOT, folder, file), 'utf8').split('\n')
      lines.forEach((line, index) => {
        // A // comment, not the // of a URL.
        const code = line.replace(/(^|[^:])\/\/.*$/, '$1')
        // %23 is a # inside a data URL, as in an SVG background.
        if (/(#|%23)[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(code))
          literals.push(`${folder}/${file}:${index + 1}: ${line.trim()}`)
      })
    }
  }
  assert.deepEqual(literals, [])
})

// The theme draws select arrows as data: SVG images. The page's policy allowed only its own files, so the browser
// dropped them and every drop-down lost its arrow.
test("Outpost's page policy allows every image its stylesheet uses", async () => {
  const sass = await import('sass')
  const outpost = path.join(ROOT, 'apps/outpost')
  const css = sass.compile(path.join(outpost, 'src/renderer/styles/app.scss'), {
    loadPaths: [path.join(outpost, 'node_modules')]
  }).css
  const html = fs.readFileSync(path.join(outpost, 'src/renderer/index.html'), 'utf8')
  const images = html.match(/img-src ([^;"]+)/)?.[1]?.split(' ') ?? []
  const schemes = new Set([...css.matchAll(/url\(\s*["']?([a-z]+):/gi)].map(([, scheme]) => scheme + ':'))
  assert.ok(schemes.size > 0, 'the stylesheet uses images')
  for (const scheme of schemes) assert.ok(images.includes(scheme), `img-src allows ${scheme} images`)
})

test("Outpost's phone query matches the breakpoint its stylesheet uses", async () => {
  const { phoneQuery } = await import('../src/renderer/settings-view.ts')
  const app = fs.readFileSync(path.join(ROOT, 'apps/outpost/src/renderer/styles/app.scss'), 'utf8')
  const narrow = /\$narrow:\s*(\d+px)/.exec(app)?.[1]
  assert.ok(narrow, 'app.scss sets $narrow')
  assert.equal(phoneQuery, `(max-width: ${narrow})`)
})

test('a disabled primary button looks disabled, as every other button does', async () => {
  const sass = await import('sass')
  const css = sass.compile(path.join(ROOT, 'apps/outpost/src/renderer/styles/app.scss'), {
    loadPaths: [path.join(ROOT, 'apps/outpost/node_modules')],
    style: 'expanded'
  }).css
  // The accent colour must not reach a disabled button, or it would win over the theme's muted disabled colour.
  const colours = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(
      ([, selectors, body]) =>
        /(^|;)\s*color:/.test(body ?? '') && selectors?.split(',').some(one => /\.btn\.primary\s*$/.test(one))
    )
    .map(([rule]) => rule.trim())
  assert.deepEqual(colours, [])
})
