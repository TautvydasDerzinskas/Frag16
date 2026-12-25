import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { applyLook, DEFAULT_LOOK, parseLook } from '../src/renderer/look.ts'
import { modeInfo } from '../src/shared/games.ts'
import { GAME_MODES } from '../src/shared/modes.ts'

const app = path.join(import.meta.dirname, '..')

test('the stored look is used, and anything missing or broken falls back to the default', () => {
  assert.deepEqual(parseLook('{"theme":"light","glass":"solid"}'), { theme: 'light', glass: 'solid' })
  assert.deepEqual(parseLook('{"theme":"light"}'), { ...DEFAULT_LOOK, theme: 'light' })
  for (const raw of [null, '', '{', 'null', '"light"', '[]', '{"theme":"pink","glass":3}'])
    assert.deepEqual(parseLook(raw), DEFAULT_LOOK, String(raw))
})

test('the look is set on the page as the attributes its styles read', () => {
  const root = { dataset: {} as Record<string, string> }
  applyLook({ theme: 'dark', glass: 'clear' }, root as unknown as HTMLElement)
  assert.deepEqual(root.dataset, { theme: 'dark', glass: 'clear' })
  const tokens = fs.readFileSync(path.join(app, 'src/renderer/styles/_tokens.scss'), 'utf8')
  for (const selector of [
    "[data-theme='light']",
    "[data-theme='dark']",
    "[data-glass='clear']",
    "[data-glass='solid']"
  ])
    assert.ok(tokens.includes(selector), selector)
})

test("the look is applied in the head, before the page's first paint", () => {
  for (const file of ['index.html', 'docker.html', 'login.html']) {
    const html = fs.readFileSync(path.join(app, 'src/renderer', file), 'utf8')
    const at = html.indexOf('<script src="look.js"></script>')
    assert.ok(at > 0 && at < html.indexOf('<body'), file)
  }
})

test("a mode's picture ships with the page, and a mode without one has a scene of colours", () => {
  const tokens = fs.readFileSync(path.join(app, 'src/renderer/styles/_tokens.scss'), 'utf8')
  for (const mode of GAME_MODES) {
    const { picture } = modeInfo(mode)
    if (picture) assert.ok(fs.existsSync(path.join(app, `src/assets/art/${picture}.webp`)), mode)
    else assert.match(tokens, new RegExp(`\\[data-mode='${mode}'\\] \\{[^}]*--scene:\\s*radial-gradient`), mode)
  }
})
