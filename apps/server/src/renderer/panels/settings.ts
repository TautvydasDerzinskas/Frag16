// The settings form: General (name, starting map, players, network and port), Rules and Bots, saved together. Admins sits
// in the same form but applies at once (admins.ts).
import { modeInfo, modeOf } from '../../shared/games.ts'
import { $, $$, errorMessage, on } from '../dom.ts'
import { download, downloading } from '../downloads.ts'
import type { Bots, Rules } from '../../games/cs16/settings.ts'
import type { Settings } from '../../shared/types.ts'
import { saveForm, settle, withEdits } from '../forms.ts'
import { notify } from '../notify.ts'
import { savingNote } from '../settings-view.ts'
import { onSelect } from '../nav.ts'
import { type AppData, apply, current } from '../store.ts'
import { accessNote, accessOf, isActive, isBusy, networkOf } from '../view.ts'
import * as game from './game.ts'
import { fillMaps } from '../map-select.ts'

const api = () => window.frag16
const input = (id: string) => $<HTMLInputElement>('#' + id)
const choice = (id: string) => $<HTMLSelectElement>('#' + id)
const startup = ['mapChoice', 'maxPlayers', 'port', 'access'] as const
/** Each form field and the settings it edits. */
const fields: Record<string, (keyof Settings)[]> = {
  serverName: ['name'],
  mapChoice: ['map'],
  maxPlayers: ['slots'],
  port: ['port'],
  access: ['lan', 'listed']
}
/** The host's edits so far, so a save that finishes late doesn't refill over newer ones. */
let edits = 0
/**
 * Settings the host changed since the form was filled, with the edit count of each one's last change. Only these
 * are saved, so a change made in another tab stays.
 */
const edited = new Map<keyof Settings, number>()
/** The Rules and Bots sections' values: saved ones, or the host's unsaved changes once edited. */
let rules: Rules
let bots: Bots

function showError(message = ''): void {
  const box = $('#error')
  box.textContent = message
  box.hidden = !message
}

/** Puts the saved settings in the form. With `keep`, fields the host edited keep their unsaved values. */
function fill(keep = false): void {
  const { settings, maps } = current()
  if (!keep) edited.clear()
  // A game mode change changes the maps on offer: an edited map the server no longer offers gives way to the saved one.
  const mapChoice = choice('mapChoice')
  const chosen = mapChoice.value
  if (fillMaps(mapChoice, maps, modeOf(settings)) && mapChoice.value !== chosen) edited.delete('map')
  const set = (key: keyof Settings, write: () => void) => {
    if (!edited.has(key)) write()
  }
  set('name', () => {
    input('serverName').value = settings.name
  })
  set('map', () => {
    mapChoice.value = settings.map
  })
  set('slots', () => {
    input('maxPlayers').value = String(settings.slots)
  })
  set('port', () => {
    input('port').value = String(settings.port)
  })
  set('lan', () => {
    choice('access').value = accessOf(settings)
  })
  set('rules', () => {
    rules = settings.rules
  })
  set('bots', () => {
    bots = settings.bots
  })
  showNote()
}

/** The note under the Network choice, for the choice and port in the form. */
function showNote(): void {
  const note = accessNote(
    choice('access').value,
    input('port').valueAsNumber || current().settings.port,
    current().servicePort
  )
  $('#warning').textContent = note ?? ''
  $('#warning').hidden = !note
}

/** The slots the form holds, while it holds a valid number, for the bot slot strip. */
function slots(): number {
  const value = input('maxPlayers').valueAsNumber
  return Number.isInteger(value) && value >= 2 && value <= 32 ? value : current().settings.slots
}

const drawGame = (data: AppData) => game.render(data, { rules, bots, slots: slots() }, downloading() === 'bots')

/** Takes a change from the Rules or Bots section into the draft. */
function change(patch: game.Change): void {
  edits++
  if (patch.rules) {
    rules = { ...rules, ...patch.rules }
    edited.set('rules', edits)
  }
  if (patch.bots) {
    bots = { ...bots, ...patch.bots }
    edited.set('bots', edits)
  }
  drawGame(current())
}

function guard<T>(task: () => Promise<T>): () => Promise<T | undefined> {
  return async () => {
    showError()
    try {
      return await task()
    } catch (error) {
      showError(errorMessage(error))
      return undefined
    }
  }
}

export function init(): void {
  game.init(change)
  fill()
  $('#settings').addEventListener('input', event => {
    // The Admins section's fields belong to a form of their own.
    if ((event.target as HTMLInputElement).form?.id !== 'settings') return
    const keys = fields[(event.target as Element).id] ?? []
    edits++
    for (const key of keys) edited.set(key, edits)
    if (keys.includes('slots')) drawGame(current())
    if (keys.includes('lan') || keys.includes('port')) showNote()
  })
  on(
    '#installBots',
    'click',
    guard(() => download('bots', () => api().installBots())),
    notify
  )
  on(
    '#revert',
    'click',
    () => {
      fill()
      drawGame(current())
      showError()
    },
    notify
  )
  on(
    '#settings',
    'submit',
    guard(async () => {
      const saved = current().settings
      const submitted = new Map(edited)
      const settings = withEdits(
        saved,
        {
          ...saved,
          name: input('serverName').value,
          map: choice('mapChoice').value,
          slots: input('maxPlayers').valueAsNumber,
          port: input('port').valueAsNumber,
          ...networkOf(choice('access').value),
          rules,
          bots
        },
        submitted.keys()
      )
      // The fields stay usable while it saves; edits made meanwhile stay in the form, still unsaved. The fields this
      // save stored are no longer edits, so a later change from another tab shows in them again.
      if (
        !(await saveForm(
          async () => apply(await api().save(settings)),
          () => edits,
          () => fill()
        ))
      ) {
        settle(edited, submitted)
        fill(true)
      }
      notify('Settings saved.')
    }),
    notify
  )
  onSelect(() => fill(true))
}

/** Forgets the host's unsaved edits: the page shows another server now. */
export function reset(): void {
  edited.clear()
  showError()
}

export function render(data: AppData): void {
  const active = isActive(data.state.status)
  const busy = downloading()
  fill(true)
  for (const id of startup) $<HTMLInputElement | HTMLSelectElement>('#' + id).disabled = active || busy === 'engine'
  $('#live').hidden = !active
  $('#generalMode').textContent = `Mode: ${modeInfo(modeOf(data.settings)).name}`
  for (const button of $$<HTMLButtonElement>('#settings > .actions button')) button.disabled = !!busy
  if (isBusy(data.state.status)) $<HTMLButtonElement>('#save').disabled = true
  $('#savingNote').textContent = savingNote(data.state.status)
  drawGame(data)
}
