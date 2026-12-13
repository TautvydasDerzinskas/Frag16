import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { defaults } from '../src/main/config.ts'
import { createController, type Host } from '../src/main/controller.ts'

function host(extra: Partial<Host> = {}): Host {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-controller-'))
  return { root: path.join(folder, 'engine'), file: path.join(folder, 'server.json'), bundle: null, hasTray: false, ...extra }
}

test('the controller hands the host the address and log lines as text to copy', () => {
  const controller = createController(host())
  assert.equal(controller.handlers.copy('address'), `127.0.0.1:${defaults().port}`)
  const text = String(controller.handlers.copy('logs'))
  assert.match(text, /Outpost initialized\./)
  assert.equal(text.split('\n').length, controller.server.logs.length)
})

// A container decides where the game data is and that the server listens on every interface; a saved settings file
// from elsewhere can't change either.
test("a host's fixed settings hold over the saved ones", () => {
  const settings = host()
  fs.writeFileSync(settings.file, JSON.stringify({ ...defaults(), lan: false, folder: '/somewhere/else' }))
  const controller = createController({ ...settings, fixed: { lan: true, folder: '/data/game' } })
  assert.equal(controller.settings().lan, true)
  assert.equal(controller.settings().folder, '/data/game')
  assert.equal(controller.snapshot().settings.folder, '/data/game')
})

test('a host with no folder picker keeps the game data it started with', async () => {
  const controller = createController(host())
  await assert.rejects(Promise.resolve().then(() => controller.handlers.browse(undefined)), /keeps its game data/)
})

test('the game data found without asking is used only when nothing was saved', () => {
  const found = fs.mkdtempSync(path.join(os.tmpdir(), 'outpost-game-'))
  assert.equal(createController(host({ defaultFolder: found })).settings().folder, found)
  const saved = host({ defaultFolder: found })
  fs.writeFileSync(saved.file, JSON.stringify({ ...defaults(), folder: '' }))
  assert.equal(createController(saved).settings().folder, '')
})

test('a closed controller starts nothing more', async () => {
  const controller = createController(host())
  assert.equal(controller.active(), false)
  await controller.close()
  assert.throws(() => controller.handlers.start(undefined), /Wait for the current operation to finish/)
})
