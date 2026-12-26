import assert from 'node:assert/strict'
import test from 'node:test'
import { labelled, path, scale, size, startLevel, x, y } from '../src/renderer/climb.ts'
import { keyStep, setStepper, type Stepper } from '../src/renderer/controls.ts'
import { countdown, duration, logLabels } from '../src/renderer/format.ts'
import { pickOrRevert, saveForm, sendLine, settle, toggleClick, withEdits } from '../src/renderer/forms.ts'
import { fillMaps } from '../src/renderer/map-select.ts'
import {
  type AmxxState,
  amxxBlocked,
  botSentence,
  botsBlocked,
  engineView,
  capacityLabel,
  fillLimit,
  modeLock,
  people,
  savingNote,
  sectionStep,
  shieldBlocked,
  slotCells,
  slotStrip,
  whenLabel
} from '../src/renderer/settings-view.ts'
import { defaultBots } from '../src/games/cs16/options.ts'
import { mapsFor, STOCK_MAPS } from '../src/games/cs16/maps.ts'
import {
  accessNote,
  accessOf,
  amxxStatus,
  busyReason,
  climbCaption,
  downloadLabel,
  downloadShare,
  hint,
  isActive,
  isBusy,
  isChanging,
  networkLabel,
  networkOf,
  nextMap,
  pageAddress,
  pageTitle,
  playButton,
  pluginHint,
  settingsHint,
  settingsSummary,
  switchView,
  rosterEmpty,
  toggle,
  uptime
} from '../src/renderer/view.ts'
import { setupView, showSetup } from '../src/renderer/setup-view.ts'
import { needsSetup } from '../src/renderer/store.ts'
import type { Bots } from '../src/games/cs16/settings.ts'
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

test('Play opens the game only while the server is online', () => {
  assert.deepEqual(playButton('Online'), { disabled: false, title: 'Play on this server in a new tab' })
  for (const status of ['Offline', 'Starting', 'No response', 'Stopping', 'Failed'] as const)
    assert.deepEqual(playButton(status), { disabled: true, title: 'Start the server to play on it' })
})

test('the main button stops a running server, starts a ready one and opens the set-up window for a new host', () => {
  assert.equal(toggle('Online', false).action, 'stop')
  assert.deepEqual(toggle('Offline', true), {
    action: 'setup',
    label: 'Set up',
    icon: 'i-sliders',
    disabled: false
  })
  assert.deepEqual(toggle('Failed', false), {
    action: 'start',
    label: 'Start',
    icon: 'i-play',
    disabled: false
  })
  assert.equal(isActive('No response'), true)
  assert.equal(isBusy('Online'), false)
  assert.equal(isBusy('Stopping'), true)
  assert.equal(isBusy('Offline'), false)
})

test('the main button waits while the server starts or stops, and still stops one that does not answer', () => {
  const locked = { Offline: false, Starting: true, Online: false, 'No response': false, Stopping: true, Failed: false }
  for (const [status, disabled] of Object.entries(locked) as [ServerState['status'], boolean][]) {
    assert.equal(isChanging(status), disabled, status)
    assert.equal(toggle(status, false).disabled, disabled, status)
    assert.equal(!!busyReason(status), isBusy(status), `${status} gives a reason exactly when it is busy`)
  }
  assert.equal(toggle('Starting', false).label, 'Starting…')
  assert.equal(toggle('Stopping', false).label, 'Stopping…')
  assert.equal(toggle('No response', false).action, 'stop')
})

/** The Start/Stop button's click, with what it did in order. `calls` holds each call open until it's answered. */
function clicks() {
  const steps: string[] = []
  const calls: ReturnType<typeof pending<void>>[] = []
  const call = (name: string) => () => {
    steps.push(name)
    const answer = pending<void>()
    calls.push(answer)
    return answer.promise
  }
  const click = toggleClick({
    setup: () => steps.push('setup'),
    watch: () => steps.push('console'),
    start: call('start'),
    stop: call('stop'),
    lock: locked => steps.push(locked ? 'lock' : 'unlock')
  })
  return { click, steps, calls }
}

test('Start and Stop open the console before the call, and lock the button until it is answered', async () => {
  for (const [status, action] of [
    ['Offline', 'start'],
    ['Online', 'stop'],
    ['No response', 'stop']
  ] as const) {
    const { click, steps, calls } = clicks()
    const first = click(toggle(status, false))
    assert.deepEqual(steps, ['console', 'lock', action])
    await click(toggle(status, false))
    assert.equal(steps.length, 3, 'a second click does nothing')
    calls[0]?.resolve()
    await first
    assert.equal(steps.at(-1), 'unlock')
  }
})

test('setting up opens its window, and a click while the server starts or stops does nothing', async () => {
  const { click, steps } = clicks()
  await click(toggle('Starting', false))
  await click(toggle('Stopping', false))
  assert.deepEqual(steps, [])
  await click(toggle('Offline', true))
  assert.deepEqual(steps, ['setup'])
})

test('a start that fails says why and unlocks the button for another try', async () => {
  const { click, steps, calls } = clicks()
  const first = click(toggle('Offline', false))
  calls[0]?.reject(Error('Port 27015 is in use.'))
  await assert.rejects(first, /in use/)
  assert.equal(steps.at(-1), 'unlock')
  const second = click(toggle('Failed', false))
  assert.equal(steps.at(-1), 'start')
  calls[1]?.resolve()
  await second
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
  assert.doesNotMatch(pluginHint({ available: true, state: { status: 'Stopping' } }), /Stop the server/)
})

test("a plugin's settings say why they can't change, or when a change applies", () => {
  const view = { available: true, state: { status: 'Offline' as const }, name: 'War3FT', on: true }
  assert.equal(settingsHint(view), 'Changes save straight away and apply on the next start.')
  assert.equal(settingsHint({ ...view, on: false }), "War3FT is off. Its settings are kept for when it's on.")
  assert.equal(settingsHint({ ...view, state: online }), "Stop the server to change War3FT's settings.")
  assert.equal(settingsHint({ ...view, state: { status: 'Starting' } }), "Stop the server to change War3FT's settings.")
  assert.equal(
    settingsHint({ ...view, state: { status: 'Stopping' } }),
    "War3FT's settings can change once the server has stopped."
  )
  assert.match(settingsHint({ ...view, available: false }), /need AMX Mod X/)
  const xp = { setting: { name: 'XP' }, choice: { name: 'Saved' } }
  assert.equal(settingsSummary([xp]), 'XP: Saved')
  assert.equal(
    settingsSummary([xp, { setting: { name: 'Limit' }, choice: { name: '200 ms' } }]),
    'XP: Saved, Limit: 200 ms'
  )
  assert.equal(settingsSummary([]), '')
})

const quick = [15, 25, 37, 49, 61, 73, 85, 94, 108, 119]
const saved = [17, 30, 50, 83, 140, 240, 418, 738, 1272, 2186]

test("a choice's climb: both climbs on one log scale of kills, with room past the slower one's top level", () => {
  const at = scale([quick, saved])
  assert.equal(at.low, 10)
  assert.equal(at.high, 2186 * 1.4)
  assert.equal(at.levels, 10)
  assert.deepEqual(at.ticks, [10, 100, 1000])
  // The scale is the chart's from edge to edge: kills along it, levels up it.
  assert.equal(x(at, at.low), size.left)
  assert.equal(x(at, at.high), size.width - size.right)
  assert.equal(y(at, 0), size.height - size.bottom)
  assert.equal(y(at, 10), size.top)
  // Ten times the kills is the same step along it, wherever it is.
  assert.ok(Math.abs(x(at, 1000) - x(at, 100) - (x(at, 100) - x(at, 10))) <= 0.1)
  // A slow climb reaches each level further along than a quick one does.
  for (const [level, kills] of quick.entries()) assert.ok(x(at, kills) < x(at, saved[level] ?? 0))
  // A climb starts at no kills shown and level 0, steps to each level at its kills, then runs on to the edge.
  const steps = path(at, quick)
  assert.match(steps, new RegExp(`^M${size.left} ${size.height - size.bottom}H${x(at, 15)}V${y(at, 1)}H`))
  assert.equal(steps.match(/V/g)?.length, 10)
  assert.ok(steps.endsWith(`V${size.top}H${size.width - size.right}`))
  // A climb of other lengths and counts sets its own scale.
  assert.deepEqual(scale([[3, 8, 40]]), { low: 1, high: 40 * 1.4, levels: 3, ticks: [1, 10] })
})

// A start level gives a race its first levels for no kills: the climb starts up the chart, at that level.
test('a climb from a start level starts at that level, and its first kills set the scale', () => {
  const started = [0, 0, 0, 6, 14, 23]
  assert.equal(startLevel(started), 3)
  assert.equal(startLevel(quick), 0)
  assert.equal(startLevel([0, 0]), 2)
  const at = scale([started, [0, 0, 0, 40, 90, 150]])
  assert.equal(at.low, 1, 'the fewest kills to a level, not the levels that take none')
  assert.equal(at.levels, 6)
  const steps = path(at, started)
  assert.match(steps, new RegExp(`^M${size.left} ${y(at, 3)}H${x(at, 6)}V${y(at, 4)}H`))
  assert.equal(steps.match(/V/g)?.length, 3)
  assert.ok(steps.endsWith(`V${size.top}H${size.width - size.right}`))
  assert.doesNotMatch(steps, /Infinity|NaN/)
  assert.equal(climbCaption(started), 'Level 6 after about 23 kills')
})

// Double XP from level 5 came to about 1,000 kills, so the scale ended just past the 1,000 tick, and its label ran into
// the axis's name.
test("a tick's kills are written under it unless they would run into the axis's name", () => {
  const usual = scale([quick, saved])
  assert.deepEqual(
    usual.ticks.map(kills => labelled(usual, kills)),
    [true, true, true]
  )
  const short = scale([
    [0, 0, 0, 0, 0, 3, 6, 10, 15, 29],
    [0, 0, 0, 0, 0, 50, 140, 300, 560, 1023]
  ])
  assert.deepEqual(short.ticks, [1, 10, 100, 1000])
  assert.deepEqual(
    short.ticks.map(kills => labelled(short, kills)),
    [true, true, true, false]
  )
})

test('a climb comes to a level after a rounded number of kills', () => {
  assert.equal(climbCaption(quick), 'Level 10 after about 120 kills')
  assert.equal(climbCaption(saved), 'Level 10 after about 2,200 kills')
  assert.equal(climbCaption([4, 9, 15]), 'Level 3 after about 15 kills')
})

test('the roster and the line under the name say what is missing, and nothing when nothing is', () => {
  assert.equal(rosterEmpty({ status: 'Offline' }), 'Players will appear here when the server is online.')
  assert.equal(
    rosterEmpty({ ...online, players: 0 }),
    'No one is playing. The address under the name is how they join.'
  )
  assert.equal(rosterEmpty(online), 'Waiting for player details…')
  const ready = { installed: true, engineOutdated: false, folder: '/games/hl' }
  assert.equal(
    hint({ status: 'Offline' }, { ...ready, installed: false, folder: '' }),
    'Set up the engine to get started.'
  )
  assert.match(hint({ status: 'Offline' }, { ...ready, folder: '' }) ?? '', /^Choose the folder/)
  assert.equal(hint({ status: 'Offline' }, ready), undefined)
  assert.match(hint({ status: 'Offline' }, { ...ready, engineOutdated: true }) ?? '', /Game files/)
  assert.equal(hint(online, { ...ready, engineOutdated: true }), undefined)
  assert.equal(hint({ status: 'Failed', error: 'Port in use' }, ready), 'Port in use')
})

/** A promise to settle by hand, so a test can act while the main process "works". */
function pending<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

test('a console line typed while the last one is sent stays in the field', async () => {
  const field = { value: 'status' }
  const sent: string[] = []
  const wait = pending()
  const sending = sendLine(field, async line => {
    sent.push(line)
    await wait.promise
  })
  assert.equal(field.value, '')
  field.value = 'users'
  wait.resolve()
  await sending
  assert.deepEqual(sent, ['status'])
  assert.equal(field.value, 'users')

  // A failed line comes back into an empty field, and never over a newer one.
  const empty = { value: 'map de_nuke' }
  await assert.rejects(
    sendLine(empty, async () => {
      throw new Error('offline')
    })
  )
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
  await pickOrRevert(picker, 'de_dust2', async map => {
    changed.push(map)
  })
  assert.deepEqual(changed, ['de_nuke'])
  assert.equal(picker.value, 'de_nuke')
  await assert.rejects(
    pickOrRevert(picker, 'de_dust2', async () => {
      throw new Error('save failed')
    }),
    /save failed/
  )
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
  assert.deepEqual(withEdits(saved, form, new Set(['name'] as const)), {
    name: 'New name',
    map: 'de_inferno',
    slots: 16
  })
  assert.deepEqual(withEdits(saved, form, new Set()), saved)
})

test('a save forgets the edits it stored but keeps edits made while it ran', () => {
  const edited = new Map<string, number>([
    ['map', 1],
    ['name', 2]
  ])
  const submitted = new Map(edited)
  // The name is edited again while the save runs, and the port for the first time.
  edited.set('name', 3)
  edited.set('port', 4)
  settle(edited, submitted)
  assert.deepEqual(
    [...edited],
    [
      ['name', 3],
      ['port', 4]
    ]
  )
  assert.deepEqual(
    withEdits({ map: 'a', name: 'b' }, { map: 'c', name: 'd' }, new Map<'map' | 'name', number>([['name', 1]]).keys()),
    { map: 'a', name: 'd' }
  )
})

test('settings saved late do not refill over edits made while saving', async () => {
  let edits = 0
  const filled: string[] = []
  assert.equal(
    await saveForm(
      async () => 'saved',
      () => edits,
      saved => filled.push(saved)
    ),
    true
  )
  assert.deepEqual(filled, ['saved'])
  const wait = pending<string>()
  const saving = saveForm(
    () => wait.promise,
    () => edits,
    saved => filled.push(saved)
  )
  edits++
  wait.resolve('late')
  assert.equal(await saving, false)
  assert.deepEqual(filled, ['saved'])
})

const fillTo6: Bots = { ...defaultBots(), enabled: true, fill: 6 }
const plain = (parts: { text: string }[]) => parts.map(part => part.text).join('')

test('a setting is tagged with when a saved change applies: at start while stopped, as it applies while running', () => {
  assert.equal(whenLabel('next round', false), 'at start')
  assert.equal(whenLabel('next round', true), 'next round')
  assert.equal(whenLabel('now', true), 'now')
  assert.match(savingNote('Online'), /Nothing restarts/)
  assert.match(savingNote('Offline'), /when the server starts/)
  assert.match(savingNote('Failed'), /when the server starts/)
  for (const status of ['Starting', 'Stopping', 'No response'] as const)
    assert.match(savingNote(status), /^(Wait|The server isn't answering).* Unsaved changes stay here\.$/, status)
})

test('people are the players less the bots, and none while the server is stopped', () => {
  assert.equal(people({ status: 'Online', players: 6, bots: 3 }), 3)
  assert.equal(people({ status: 'Online', players: 2 }), 2)
  assert.equal(people({ status: 'Offline', players: 6, bots: 3 }), 0)
})

test('the bot sentence says how many bots play beside the people online', () => {
  const running = (players: number, bots: number): ServerState => ({ status: 'Online', players: players + bots, bots })
  assert.equal(
    plain(botSentence(fillTo6, running(3, 3), 16)),
    '3 people online, so 3 bots play. One leaves each time someone joins.'
  )
  assert.equal(
    plain(botSentence(fillTo6, running(1, 5), 16)),
    '1 person online, so 5 bots play. One leaves each time someone joins.'
  )
  assert.equal(
    plain(botSentence(fillTo6, running(5, 1), 16)),
    '5 people online, so 1 bot plays. One leaves each time someone joins.'
  )
  assert.equal(plain(botSentence(fillTo6, running(8, 0), 16)), '8 people online, so no bots are needed.')
  assert.equal(plain(botSentence(fillTo6, running(0, 0), 16)), 'No bots until someone joins.')
  assert.equal(
    plain(botSentence({ ...fillTo6, playWhenEmpty: true }, running(0, 6), 16)),
    'No one online, so 6 bots play. One leaves each time someone joins.'
  )
  assert.equal(plain(botSentence({ ...fillTo6, enabled: false }, running(3, 0), 16)), 'Bots are off.')
  assert.equal(
    plain(botSentence(fillTo6, { status: 'Offline' }, 16)),
    'When the server runs, bots keep it at 6 players once someone joins.'
  )
  // Bots leave a slot free, so a fill as large as the server stops one short of it.
  assert.equal(
    plain(botSentence({ ...fillTo6, fill: 4 }, { status: 'Offline' }, 4)),
    'When the server runs, bots keep it at 3 players once someone joins.'
  )
  // The counts are bold, the rest plain.
  assert.deepEqual(
    botSentence(fillTo6, running(3, 3), 16)
      .filter(part => part.strong)
      .map(part => part.text),
    ['3 people', '3 bots']
  )
})

// Bots turned on in the form but not saved read "5 bots play" while none did.
test('the bot sentence says unsaved changes apply once saved, while the server runs', () => {
  const running = (players: number): ServerState => ({ status: 'Online', players, bots: 0 })
  assert.equal(
    plain(botSentence(fillTo6, running(1), 16, false)),
    'Once you save: 1 person online, so 5 bots play. One leaves each time someone joins.'
  )
  assert.equal(
    plain(botSentence({ ...fillTo6, enabled: false }, running(1), 16, false)),
    'Once you save: bots are off.'
  )
  assert.equal(plain(botSentence(fillTo6, running(0), 16, false)), 'Once you save: no bots until someone joins.')
  assert.equal(
    plain(botSentence(fillTo6, { status: 'Offline' }, 16, false)),
    'When the server runs, bots keep it at 6 players once someone joins.'
  )
})

test('the slot strip puts people first, then bots, and always leaves a slot free', () => {
  const state: ServerState = { status: 'Online', players: 5, bots: 3 }
  assert.deepEqual(slotCells(fillTo6, state, 8), ['person', 'person', 'bot', 'bot', 'bot', 'bot', 'free', 'free'])
  // Filling to every slot still keeps one free for the next person, as YaPB does.
  assert.deepEqual(slotCells({ ...fillTo6, fill: 4 }, { status: 'Online', players: 1 }, 4), [
    'person',
    'bot',
    'bot',
    'free'
  ])
  assert.deepEqual(slotCells(fillTo6, { status: 'Offline' }, 4), ['free', 'free', 'free', 'free'])
})

test('the Bots section explains why it is blocked: no engine, or an engine from before bots', () => {
  assert.match(botsBlocked({ installed: false, botsInstalled: false }) ?? '', /Install the engine/)
  assert.match(botsBlocked({ installed: true, botsInstalled: false }) ?? '', /Download YaPB/)
  assert.equal(botsBlocked({ installed: true, botsInstalled: true }), undefined)
})

const amxxOn: AmxxState = { available: true, enabled: true, gamedataMismatch: false, plugins: [] }

test('the bomb countdown can change only with AMX Mod X on, whatever the game library', () => {
  assert.equal(amxxBlocked(amxxOn), undefined)
  // It needs no buy events, so a game library AMX Mod X wasn't built for still counts down.
  assert.equal(amxxBlocked({ ...amxxOn, gamedataMismatch: true }), undefined)
  assert.match(amxxBlocked({ ...amxxOn, enabled: false }) ?? '', /AMX Mod X/)
})

test('the shield rule can change only with AMX Mod X on', () => {
  assert.equal(shieldBlocked(amxxOn), undefined)
  assert.match(shieldBlocked({ ...amxxOn, enabled: false }) ?? '', /AMX Mod X/)
  assert.match(shieldBlocked({ ...amxxOn, available: false, enabled: false }) ?? '', /AMX Mod X/)
})

// Without gamedata for the installed game library, AMX Mod X sees no buys, so a shield the rule refuses could be bought.
test('the shield rule shows as unenforced when the game library does not fit AMX Mod X', () => {
  assert.match(shieldBlocked({ ...amxxOn, gamedataMismatch: true }) ?? '', /can't enforce this/)
})

// Zombie Plague sets these rules only when it runs, which takes AMX Mod X.
test('a game mode locks the rules it sets only while AMX Mod X runs it', () => {
  const zombie = { ...amxxOn, plugins: ['zombie_plague'] }
  assert.equal(modeLock('flashlight', zombie), 'Zombie Plague sets this itself.')
  assert.equal(modeLock('buyTime', zombie), 'Zombie Plague sets this itself.')
  assert.equal(modeLock('roundTime', zombie), undefined)
  assert.equal(modeLock('flashlight', { ...zombie, enabled: false }), undefined)
  assert.equal(modeLock('flashlight', { ...zombie, available: false }), undefined)
})

// Bots leave a slot free, so Fill to stops one below the server's slots, where the server stops them.
test('Fill to goes no higher than bots can fill', () => {
  assert.equal(fillLimit(4), 3)
  assert.equal(fillLimit(32), 31)
  assert.equal(fillLimit(2), 1)
})

test('the player count and the strip of slots count bots apart from people', () => {
  assert.equal(capacityLabel({ status: 'Online', players: 6, bots: 3 }, 16), '3 + 3 bots of 16')
  assert.equal(capacityLabel({ status: 'Online', players: 2, bots: 1 }, 16), '1 + 1 bot of 16')
  assert.equal(capacityLabel({ status: 'Online', players: 2 }, 16), '2 of 16')
  assert.equal(capacityLabel({ status: 'Offline' }, 12), '0 of 12')
  assert.deepEqual(slotStrip({ status: 'Online', players: 3, bots: 1 }, 5), ['person', 'person', 'bot', 'free', 'free'])
  assert.deepEqual(
    slotStrip({ status: 'Offline', players: 3, bots: 1 }, 2),
    ['free', 'free'],
    'a stopped server is empty'
  )
})

test('changing the mode stops a running server first, and waits while it starts or stops', () => {
  assert.deepEqual(switchView('Offline', false, false), {
    label: 'Switch',
    note: 'The server starts in this mode next time.',
    disabled: false
  })
  assert.equal(switchView('Online', false, false).label, 'Stop and switch')
  assert.equal(switchView('Online', false, false).disabled, false)
  assert.equal(switchView('Online', true, false).disabled, true, 'it runs this mode already')
  assert.equal(switchView('Stopping', false, false).disabled, true)
  assert.equal(switchView('Online', false, true).label, 'Switching…')
})

// The buttons are disabled at either end, but the arrow keys called the step all the same, so "Fill to" could go to 0
// bots or past the server's slots.
test("a stepper's arrow keys stop where its buttons do", () => {
  const on = { disabled: false }
  const off = { disabled: true }
  assert.equal(keyStep('ArrowUp', on, on), 1)
  assert.equal(keyStep('ArrowRight', on, on), 1)
  assert.equal(keyStep('ArrowDown', on, on), -1)
  assert.equal(keyStep('ArrowLeft', on, on), -1)
  assert.equal(keyStep('ArrowDown', off, on), 0)
  assert.equal(keyStep('ArrowLeft', off, on), 0)
  assert.equal(keyStep('ArrowUp', on, off), 0)
  assert.equal(keyStep('ArrowDown', on, off), -1)
  assert.equal(keyStep('Enter', on, on), undefined)
})

test('a browser page names Docker as what publishes the server', () => {
  const local = { lan: false, listed: false }
  const lan = { lan: true, listed: false }
  const listed = { lan: true, listed: true }
  assert.equal(networkLabel(lan), 'Local network (LAN)')
  assert.equal(networkLabel(local), 'This computer only')
  assert.equal(networkLabel(lan, true), 'Published by Docker, unlisted')
  assert.equal(networkLabel(listed, true), 'Internet, listed publicly')
})

test('the arrows move through the Settings sections in a column or a row, and wrap at the ends', () => {
  assert.equal(sectionStep('ArrowDown', 0, 3), 1)
  assert.equal(sectionStep('ArrowRight', 0, 3), 1)
  assert.equal(sectionStep('ArrowUp', 0, 3), 2)
  assert.equal(sectionStep('ArrowLeft', 1, 3), 0)
  assert.equal(sectionStep('ArrowRight', 2, 3), 0)
  assert.equal(sectionStep('Home', 2, 3), 0)
  assert.equal(sectionStep('End', 0, 3), 2)
  assert.equal(sectionStep('Enter', 0, 3), undefined)
})

test('a download shows its megabytes, or a share while it checks files', () => {
  assert.equal(
    downloadLabel({ stage: 'downloading', done: 252_400_000, total: 597_565_441 }),
    'Downloading… 252 of 598 MB'
  )
  assert.equal(downloadLabel({ stage: 'verifying update', done: 30, total: 120 }), 'Verifying update… 25%')
  assert.equal(
    downloadLabel({ stage: 'updating SteamCMD', done: 4_096_000, total: 40_960_000 }),
    'Updating SteamCMD… 10%'
  )
  assert.equal(downloadShare({ stage: 'downloading', done: 150, total: 600 }), 25)
  assert.equal(downloadShare({ stage: 'downloading', done: 1, total: 0 }), 0)
})

test('the first-run window shows until the engine and the game data are here, and offers Steam where it can', () => {
  const missing = { found: false, steam: true, downloading: false }
  const found = { ...missing, found: true }
  assert.equal(showSetup({ installed: true, gameData: missing }), true)
  assert.equal(showSetup({ installed: false, gameData: found }), true)
  assert.equal(showSetup({ installed: true, gameData: found }), false)

  const data = { installed: true, gameData: missing, folder: '/data/game' }
  const web = { web: true, progress: null }
  const idle = setupView(data, web)
  assert.deepEqual([idle.download, idle.browse, idle.canOpen, idle.engineDone], [true, false, false, true])
  assert.match(idle.note, /Or mount a folder that holds valve and cstrike at \/data\/game and reload\.$/)
  assert.equal(setupView(data, { ...web, busy: 'game' }).note, 'Starting Steam…')
  const reloaded = setupView({ ...data, gameData: { ...missing, downloading: true } }, web)
  assert.equal(reloaded.download, false, 'after a reload mid-download')
  const running = setupView(data, { ...web, progress: { stage: 'downloading', done: 300e6, total: 600e6 } })
  assert.equal(running.download, false)
  assert.match(running.note, /^Downloading… 300 of 600 MB · or mount/)
  const done = setupView({ ...data, gameData: found }, web)
  assert.deepEqual([done.gameDone, done.canOpen, done.download, done.note], [true, true, false, 'Found in /data/game.'])
  const noSteam = setupView({ ...data, gameData: { ...missing, steam: false } }, web)
  assert.match(noSteam.note, /^This image can't download it: mount/)
})

test('the desktop app installs the engine itself and lets the host browse for the game', () => {
  const data = { installed: false, gameData: { found: false, steam: false, downloading: false }, folder: '' }
  const view = setupView(data, { web: false, progress: null })
  assert.deepEqual([view.install, view.browse, view.download, view.canOpen], [true, true, false, false])
  assert.match(setupView(data, { web: false, progress: null, busy: 'engine' }).engineNote, /^Downloading/)
  assert.equal(setupView(data, { web: true, progress: null }).install, false, 'the image brings its own engine')
})

test('the server needs setting up until the engine, a folder and the game data in it are all there', () => {
  const data = {
    installed: true,
    settings: { folder: '/data/game' },
    gameData: { found: true, steam: false, downloading: false }
  }
  const ready = data as unknown as Parameters<typeof needsSetup>[0]
  assert.equal(needsSetup(ready), false)
  assert.equal(needsSetup({ ...ready, gameData: { ...ready.gameData, found: false } }), true)
  assert.equal(needsSetup({ ...ready, installed: false }), true)
})

test("a browser page shows the server at the host name it was reached at, not the container's own address", () => {
  assert.equal(pageAddress('172.17.0.2:27015', 'games.example.org'), 'games.example.org:27015')
  assert.equal(pageAddress('172.17.0.2:27016', '192.168.1.20'), '192.168.1.20:27016')
  assert.equal(pageAddress('172.17.0.2:27015', '[::1]'), '[::1]:27015')
  assert.equal(pageAddress('127.0.0.1:27015', ''), '127.0.0.1:27015')
})

// A keyboard user who steps Freeze time down to 0 s with Less focused disables that button. The page then drops focus
// from it, so the next arrow key no longer reached the stepper.
test('a stepper keeps keyboard focus when the focused button reaches its end', () => {
  const document = { activeElement: undefined as unknown }
  const focus = (node: { disabled: boolean }) => () => {
    document.activeElement = node
  }
  const less = { disabled: false, ownerDocument: document, focus: () => {} }
  const more = { disabled: false, ownerDocument: document, focus: () => {} }
  less.focus = focus(less)
  more.focus = focus(more)
  const stepper = { less, more, value: { textContent: '' } } as unknown as Stepper
  document.activeElement = less
  setStepper(stepper, '0 s', { min: true, max: false }, false)
  assert.equal(document.activeElement, more, 'Less reached the minimum, so More takes focus')
  setStepper(stepper, '9 s', { min: false, max: true }, false)
  assert.equal(document.activeElement, less, 'More reached the maximum, so Less takes focus')
  // A locked stepper has no button to take focus, and an update elsewhere leaves focus where it is.
  setStepper(stepper, '9 s', { min: false, max: true }, true)
  assert.equal(document.activeElement, less)
  document.activeElement = 'elsewhere'
  setStepper(stepper, '0 s', { min: true, max: false }, false)
  assert.equal(document.activeElement, 'elsewhere')
})

test('the Network choice turns into the LAN and listing settings and back, with a note on what each opens', () => {
  for (const access of ['local', 'lan', 'internet'] as const) assert.equal(accessOf(networkOf(access)), access)
  assert.deepEqual(networkOf('internet'), { lan: true, listed: true })
  assert.deepEqual(networkOf('local'), { lan: false, listed: false })
  assert.equal(accessNote('local', 27015), undefined)
  assert.match(accessNote('lan', 27015) ?? '', /all IPv4 interfaces/)
  assert.match(
    accessNote('internet', 27016) ?? '',
    /frag16\.com and Xash3D's master servers.*UDP port 27016.*27023 on TCP and UDP/
  )
})

test("a server's page in a container is named after the server, so its tab stands out from the others", () => {
  assert.equal(pageTitle('Frag16 Zombie '), 'Frag16 Zombie · Frag16 Server')
  assert.equal(pageTitle('  '), 'Frag16 Server')
})

// The map selectors list the maps the server's game mode offers, so a mode change refills them.
test('a map selector refills when the maps on offer change, and keeps its choice while it is still offered', t => {
  type FakeGroup = { label: string; children: { value: string }[]; append: (...options: { value: string }[]) => void }
  const fakeDocument = {
    createElement: (): FakeGroup => ({
      label: '',
      children: [],
      append(...options) {
        this.children.push(...options)
      }
    })
  }
  const globals = globalThis as unknown as Record<string, unknown>
  const saved = { document: globals.document, Option: globals.Option }
  Object.assign(globals, {
    document: fakeDocument,
    Option: function (text: string, value: string) {
      return { text, value }
    }
  })
  t.after(() => Object.assign(globals, saved))
  // A select shows its first option when the one chosen is gone, and takes only a value it lists.
  const select = {
    dataset: {} as Record<string, string>,
    groups: [] as FakeGroup[],
    chosen: '',
    get value() {
      return this.chosen
    },
    set value(map: string) {
      if (this.groups.some(group => group.children.some(option => option.value === map))) this.chosen = map
    },
    replaceChildren(...groups: FakeGroup[]) {
      this.groups = groups
      this.chosen = groups[0]?.children[0]?.value ?? ''
    }
  }
  const choice = select as unknown as HTMLSelectElement
  const listed = () => select.groups.map(group => [group.label, group.children.map(option => option.value)])

  assert.equal(fillMaps(choice, mapsFor('classic'), 'classic'), true)
  assert.deepEqual(listed(), [
    ['Counter-Strike 1.6', [...STOCK_MAPS]],
    ['Frag16 map pack', mapsFor('classic').filter(map => !STOCK_MAPS.includes(map))]
  ])
  select.value = 'de_mirage'
  assert.equal(fillMaps(choice, mapsFor('classic'), 'classic'), false, 'the same maps: nothing to do')
  assert.equal(fillMaps(choice, mapsFor('csdm'), 'csdm'), false, 'another mode with the same maps and groups')
  assert.equal(fillMaps(choice, mapsFor('zombie'), 'zombie'), true)
  assert.equal(listed()[0]?.[0], 'Zombie Plague maps')
  assert.equal(select.value, 'de_mirage', 'a map both modes offer stays chosen')
  select.value = 'zm_dust2'
  fillMaps(choice, mapsFor('gungame'), 'gungame')
  assert.equal(select.value, mapsFor('gungame')[0], 'a map the new mode lacks gives way')
  const groupOf = (map: string) => listed().find(([, maps]) => maps?.includes(map))?.[0]
  assert.equal(groupOf('cs_deathmatch'), 'GunGame maps', 'a map that suits GunGame shows under it there')
  fillMaps(choice, mapsFor('classic'), 'classic')
  assert.equal(groupOf('cs_deathmatch'), 'Frag16 map pack', 'and with the pack elsewhere')
})

test('the engine row installs, updates when the build is outdated, and waits for the server to stop', () => {
  const idle = { active: false, downloading: false, other: false }
  const none = { installed: false, engineOutdated: false }
  const old = { installed: true, engineOutdated: true }
  assert.deepEqual(engineView(none, idle).button, { label: 'Install engine', disabled: false })
  assert.equal(engineView({ installed: true, engineOutdated: false }, idle).button, undefined)
  assert.deepEqual(engineView(old, idle).button, { label: 'Update engine', disabled: false })
  assert.match(engineView(old, { ...idle, active: true }).text, /Stop the server/)
  assert.equal(engineView(old, { ...idle, active: true }).button?.disabled, true)
  assert.equal(engineView(old, { ...idle, other: true }).button?.disabled, true)
  assert.deepEqual(engineView(old, { ...idle, downloading: true }).button, { label: 'Updating…', disabled: true })
  assert.deepEqual(engineView(none, { ...idle, downloading: true }).button, { label: 'Installing…', disabled: true })
})
