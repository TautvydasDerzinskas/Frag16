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
        if (/(#|%23)[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(code)) literals.push(`${folder}/${file}:${index + 1}: ${line.trim()}`)
      })
    }
  }
  assert.deepEqual(literals, [])
})
