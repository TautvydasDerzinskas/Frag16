import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { managedAddons, MARKER } from '../src/games/cs16/addons.ts'
import { adminsFile, dataDir, playersFile } from '../src/games/cs16/admins.ts'
import { createController } from '../src/main/controller.ts'
import { LEGACY_USER_DATA, legacyUserData, moveLegacyUserData, renameLegacyFiles } from '../src/main/legacy.ts'

const temp = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `frag16-legacy-${name}-`))

/** An engine folder as Outpost left it: its addons marker, admins and players under their old names. */
function outpostEngine(): string {
  const root = temp('engine')
  fs.mkdirSync(dataDir(root), { recursive: true })
  fs.writeFileSync(path.join(root, 'cstrike', 'addons', '.outpost'), 'Outpost manages plugin files in this folder.\n')
  fs.writeFileSync(path.join(dataDir(root), 'outpost_admins.ini'), 'admins\n')
  fs.writeFileSync(path.join(dataDir(root), 'outpost_players.ini'), 'players\n')
  return root
}

test('an engine folder from before the rename keeps its admins, players and addons folder under the new names', () => {
  const root = outpostEngine()
  assert.throws(
    () => managedAddons(root),
    /unmanaged addons folder/,
    'without the rename, its addons folder is refused'
  )
  assert.deepEqual(renameLegacyFiles(root), [
    path.join(root, 'cstrike', 'addons', MARKER),
    path.join(dataDir(root), adminsFile),
    path.join(dataDir(root), playersFile)
  ])
  assert.equal(managedAddons(root), path.join(root, 'cstrike', 'addons'))
  assert.equal(fs.readFileSync(path.join(dataDir(root), adminsFile), 'utf8'), 'admins\n')
  assert.equal(fs.readFileSync(path.join(dataDir(root), playersFile), 'utf8'), 'players\n')
  assert.deepEqual(renameLegacyFiles(root), [], 'a second start has nothing to move')
})

test('a file already under its new name is never overwritten by the old one', () => {
  const root = outpostEngine()
  fs.writeFileSync(path.join(dataDir(root), adminsFile), 'newer\n')
  renameLegacyFiles(root)
  assert.equal(fs.readFileSync(path.join(dataDir(root), adminsFile), 'utf8'), 'newer\n')
  assert.ok(fs.existsSync(path.join(dataDir(root), 'outpost_admins.ini')))
})

test('the controller renames them when it starts, before anything reads them', () => {
  const root = outpostEngine()
  createController({ root, file: path.join(temp('settings'), 'server.json'), bundle: null, hasTray: false })
  assert.equal(fs.readFileSync(path.join(dataDir(root), adminsFile), 'utf8'), 'admins\n')
})

test("the desktop app takes Outpost's engine and settings only with its default user data folder", () => {
  const appData = temp('appdata')
  const own = path.join(appData, 'Frag16 Self-hosted Server')
  assert.equal(legacyUserData(appData, own, 'Frag16 Self-hosted Server'), path.join(appData, LEGACY_USER_DATA))
  assert.equal(legacyUserData(appData, temp('profile'), 'Frag16 Self-hosted Server'), undefined)
})

test("Outpost's user data moves into the app's, where the app has none of its own yet", () => {
  const legacy = temp('outpost')
  fs.mkdirSync(path.join(legacy, 'engine-v1', 'cstrike'), { recursive: true })
  fs.writeFileSync(path.join(legacy, 'engine-v1', 'cstrike', 'server.cfg'), 'hostname old')
  fs.writeFileSync(path.join(legacy, 'server.json'), '{"name":"old"}')
  const userData = path.join(temp('appdata'), 'Frag16 Self-hosted Server')
  assert.deepEqual(moveLegacyUserData(legacy, userData), ['engine-v1', 'server.json'])
  assert.equal(fs.readFileSync(path.join(userData, 'engine-v1', 'cstrike', 'server.cfg'), 'utf8'), 'hostname old')
  assert.equal(fs.readFileSync(path.join(userData, 'server.json'), 'utf8'), '{"name":"old"}')

  const again = temp('outpost')
  fs.writeFileSync(path.join(again, 'server.json'), '{"name":"older"}')
  assert.deepEqual(moveLegacyUserData(again, userData), [], "the app's own settings stay")
  assert.equal(fs.readFileSync(path.join(userData, 'server.json'), 'utf8'), '{"name":"old"}')
  assert.deepEqual(moveLegacyUserData(path.join(again, 'missing'), path.join(temp('none'), 'x')), [])
})
