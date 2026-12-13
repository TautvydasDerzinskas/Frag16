import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const FOLDERS = ['packages/theme/scss', 'apps/outpost/src/renderer/styles']

test('styles take every colour from the theme tokens', () => {
  const literals: string[] = []
  for (const folder of FOLDERS) {
    for (const file of fs.readdirSync(path.join(ROOT, folder)).filter(name => name.endsWith('.scss'))) {
      // The token layer is where colours are defined.
      if (file === '_tokens.scss') continue
      const lines = fs.readFileSync(path.join(ROOT, folder, file), 'utf8').split('\n')
      lines.forEach((line, index) => {
        const code = line.replace(/\/\/.*$/, '')
        if (/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(code)) literals.push(`${folder}/${file}:${index + 1}: ${line.trim()}`)
      })
    }
  }
  assert.deepEqual(literals, [])
})
