import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { GAME_MODES } from '../src/shared/modes.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
// The shared theme, Frag16 Server's styles and the website's (its in-game screens, under components/game, keep one dark
// look over the game and are checked by their own tests).
const FOLDERS = ['packages/theme/scss', 'apps/server/src/renderer/styles', 'apps/web/app', 'apps/web/components']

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

// Dark and light take every colour from the same names, so a name one of them lacks would come out as nothing.
test("Frag16 Server's styles use only custom properties that are set somewhere", () => {
  const folder = path.join(ROOT, 'apps/server/src/renderer/styles')
  const scss = fs
    .readdirSync(folder)
    .map(file => fs.readFileSync(path.join(folder, file), 'utf8'))
    .join('\n')
  const defined = new Set([...scss.matchAll(/(--[a-z0-9-]+)\s*:/g)].map(([, name]) => name))
  // A fallback covers a name that may be missing.
  const used = [...scss.matchAll(/var\((--[a-z0-9-]+)\)/g)].map(([, name]) => name)
  assert.deepEqual([...new Set(used.filter(name => !defined.has(name)))], [])
})

test('every game mode has its accent in both themes', () => {
  const tokens = fs.readFileSync(path.join(ROOT, 'apps/server/src/renderer/styles/_tokens.scss'), 'utf8')
  for (const mode of GAME_MODES) assert.equal(tokens.split(`[data-mode='${mode}']`).length - 1, 2, mode)
})

test('a disabled primary button looks disabled, as every other button does', async () => {
  const sass = await import('sass')
  const css = sass.compile(path.join(ROOT, 'apps/server/src/renderer/styles/app.scss'), {
    loadPaths: [path.join(ROOT, 'apps/server/node_modules')],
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
