import assert from 'node:assert/strict'
import test from 'node:test'
import { countdown, duration, logLabels } from '../src/renderer/format.ts'
import { pickOrRevert, saveForm, sendLine, settle, withEdits } from '../src/renderer/forms.ts'
import { amxxStatus, capacity, hint, isActive, isBusy, nextMap, pluginHint, rosterEmpty, toggle, uptime } from '../src/renderer/view.ts'
import type { ServerState } from '../src/shared/types.ts'

const online: ServerState = { status: 'Online', map: 'de_dust2', players: 3, slots: 16, since: 1_000 }

test('durations and countdowns', () => {
  assert.equal(duration(0), '00:00:00')
  assert.equal(duration(3725.9), '01:02:05')
  assert.equal(duration(-5), '00:00:00')
  assert.equal(countdown(680), '11:20')
  assert.equal(countdown(59.2), '1:00')
  assert.equal(countdown(3725), '1:02:05')
  assert.equal(countdown(-1), '0:00')
  assert.equal(logLabels.error, 'ERROR')
})

test('the main button stops a running server, starts a ready one and sends a new host to Settings', () => {
  assert.equal(toggle('Online', false).action, 'stop')
  assert.equal(toggle('Starting', true).action, 'stop')
  assert.deepEqual(toggle('Offline', true), { action: 'setup', label: 'Set up server', icon: 'i-gear' })
  assert.deepEqual(toggle('Failed', false), { action: 'start', label: 'Start server', icon: 'i-play' })
  assert.equal(isActive('No response'), true)
  assert.equal(isBusy('Online'), false)
  assert.equal(isBusy('Stopping'), true)
  assert.equal(isBusy('Offline'), false)
})

test('uptime and the next map follow the server clock', () => {
  assert.equal(uptime(online, 61_000), 60)
  assert.equal(uptime({ status: 'Offline' }, 61_000), 0)
  assert.equal(nextMap({ ...online, next: 'de_inferno', until: 681_000 }, true, 1_000), 'de_inferno in 11:20')
  assert.equal(nextMap(online, false, 0), 'Rotation off')
  assert.equal(nextMap({ status: 'Offline' }, true, 0), 'Starts with the server')
})

test('plugin status and hints', () => {
  assert.equal(amxxStatus({ available: false, enabled: true, state: online }), 'Unavailable')
  assert.equal(amxxStatus({ available: true, enabled: false, state: online }), 'Off')
  assert.equal(amxxStatus({ available: true, enabled: true, state: { status: 'Offline' } }), 'Enabled')
  assert.equal(amxxStatus({ available: true, enabled: true, state: { ...online, amxxLoaded: true } }), 'Loaded')
  assert.equal(amxxStatus({ available: true, enabled: true, state: online }), 'Unconfirmed')
  assert.match(pluginHint({ available: true, state: { ...online, unconfirmed: ['welcome'] } }), /unconfirmed/)
  assert.match(pluginHint({ available: true, state: online }), /Stop the server/)
  assert.match(pluginHint({ available: true, state: { status: 'Offline' } }), /One game mode at a time/)
})

test('roster, capacity and the status bar hint', () => {
  assert.equal(rosterEmpty({ status: 'Offline' }), 'Players will appear here when the server is online.')
  assert.equal(rosterEmpty({ ...online, players: 0 }), 'No players connected yet.')
  assert.equal(rosterEmpty(online), 'Waiting for player details…')
  assert.equal(capacity(4, 16), 25)
  assert.equal(capacity(20, 16), 100)
  assert.equal(capacity(1, 0), 0)
  const ready = { installed: true, folder: '/games/hl' }
  assert.equal(hint({ status: 'Offline' }, { installed: false, folder: '' }), 'Install the engine in Settings to get started.')
  assert.equal(hint({ status: 'Offline' }, { installed: true, folder: '' }), 'Choose the game data folder in Settings.')
  assert.equal(hint({ status: 'Offline' }, ready), 'Ready to start.')
  assert.equal(hint(online, ready), 'Online on de_dust2')
  assert.equal(hint({ status: 'Failed', error: 'Port in use' }, ready), 'Port in use')
})

/** A promise to settle by hand, so a test can act while the main process "works". */
function pending<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

test('a console line typed while the last one is sent stays in the field', async () => {
  const field = { value: 'status' }
  const sent: string[] = []
  const wait = pending()
  const sending = sendLine(field, async line => { sent.push(line); await wait.promise })
  assert.equal(field.value, '')
  field.value = 'users'
  wait.resolve()
  await sending
  assert.deepEqual(sent, ['status'])
  assert.equal(field.value, 'users')

  // A failed line comes back into an empty field, and never over a newer one.
  const empty = { value: 'map de_nuke' }
  await assert.rejects(sendLine(empty, async () => { throw new Error('offline') }))
  assert.equal(empty.value, 'map de_nuke')
  const typed = { value: 'map de_nuke' }
  const failing = pending()
  const failed = sendLine(typed, () => failing.promise)
  typed.value = 'status'
  failing.reject(new Error('offline'))
  await assert.rejects(failed)
  assert.equal(typed.value, 'status')
})

test('a map change that fails puts the selector back on the saved map', async () => {
  const picker = { value: 'de_nuke' }
  const changed: string[] = []
  await pickOrRevert(picker, 'de_dust2', async map => { changed.push(map) })
  assert.deepEqual(changed, ['de_nuke'])
  assert.equal(picker.value, 'de_nuke')
  await assert.rejects(pickOrRevert(picker, 'de_dust2', async () => { throw new Error('save failed') }), /save failed/)
  assert.equal(picker.value, 'de_dust2')
})

test('a pick that fails late does not undo a newer pick', async () => {
  const picker = { value: 'de_nuke' }
  const first = pending()
  const nuke = pickOrRevert(picker, 'de_dust2', () => first.promise)
  picker.value = 'de_inferno'
  const inferno = pickOrRevert(picker, 'de_dust2', async () => {})
  await inferno
  first.reject(new Error('save failed'))
  await assert.rejects(nuke, /save failed/)
  assert.equal(picker.value, 'de_inferno')
})

test('saving the settings form keeps settings the host did not edit', () => {
  const saved = { name: 'Old name', map: 'de_inferno', slots: 16 }
  const form = { name: 'New name', map: 'de_dust2', slots: 16 }
  assert.deepEqual(withEdits(saved, form, new Set(['name'] as const)), { name: 'New name', map: 'de_inferno', slots: 16 })
  assert.deepEqual(withEdits(saved, form, new Set()), saved)
})

test('a save forgets the edits it stored but keeps edits made while it ran', () => {
  const edited = new Map<string, number>([['map', 1], ['name', 2]])
  const submitted = new Map(edited)
  // The name is edited again while the save runs, and the port for the first time.
  edited.set('name', 3)
  edited.set('port', 4)
  settle(edited, submitted)
  assert.deepEqual([...edited], [['name', 3], ['port', 4]])
  assert.deepEqual(withEdits({ map: 'a', name: 'b' }, { map: 'c', name: 'd' }, new Map<'map' | 'name', number>([['name', 1]]).keys()),
    { map: 'a', name: 'd' })
})

test('settings saved late do not refill over edits made while saving', async () => {
  let edits = 0
  const filled: string[] = []
  assert.equal(await saveForm(async () => 'saved', () => edits, saved => filled.push(saved)), true)
  assert.deepEqual(filled, ['saved'])
  const wait = pending<string>()
  const saving = saveForm(() => wait.promise, () => edits, saved => filled.push(saved))
  edits++
  wait.resolve('late')
  assert.equal(await saving, false)
  assert.deepEqual(filled, ['saved'])
})
