// The Settings tab: name, starting map, slots, network, port, engine and game data folder.
import { $, $$, errorMessage, on } from '../dom.ts'
import type { Settings } from '../../shared/types.ts'
import { saveForm, settle, withEdits } from '../forms.ts'
import { notify } from '../notify.ts'
import { type AppData, apply, current } from '../store.ts'
import { onSelect } from '../tabs.ts'
import { isActive } from '../view.ts'

const api = () => window.outpost
const input = (id: string) => $<HTMLInputElement>('#' + id)
const choice = (id: string) => $<HTMLSelectElement>('#' + id)
const startup = ['mapChoice', 'maxPlayers', 'port', 'access'] as const
/** Each form field and the setting it edits. */
const fields: Record<string, keyof Settings> = {
  serverName: 'name', mapChoice: 'map', maxPlayers: 'slots', port: 'port', access: 'lan', folder: 'folder'
}
/** The host's edits so far, so a save that finishes late doesn't refill over newer ones. */
let edits = 0
/**
 * Settings the host changed since the form was filled, with the edit count of each one's last change. Only these
 * are saved, so a change made in another tab stays.
 */
const edited = new Map<keyof Settings, number>()
let installing = false

function showError(message = ''): void {
  const box = $('#error')
  box.textContent = message
  box.hidden = !message
}

/** Puts the saved settings in the form. With `keep`, fields the host edited keep their unsaved values. */
function fill(keep = false): void {
  const { settings } = current()
  if (!keep) edited.clear()
  const set = (key: keyof Settings, write: () => void) => { if (!edited.has(key)) write() }
  set('name', () => { input('serverName').value = settings.name })
  set('map', () => { choice('mapChoice').value = settings.map })
  set('slots', () => { input('maxPlayers').value = String(settings.slots) })
  set('port', () => { input('port').value = String(settings.port) })
  set('lan', () => { choice('access').value = settings.lan ? 'lan' : 'local' })
  set('folder', () => { input('folder').value = settings.folder })
  $('#warning').hidden = choice('access').value !== 'lan'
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

export function init({ maps }: AppData): void {
  choice('mapChoice').replaceChildren(...maps.map(map => new Option(map, map)))
  fill()
  $('#settings').addEventListener('input', event => {
    const key = fields[(event.target as Element).id]
    edits++
    if (key) edited.set(key, edits)
  })
  choice('access').addEventListener('change', () => { $('#warning').hidden = choice('access').value !== 'lan' })
  on('#browse', 'click', guard(async () => {
    const folder = await api().browse()
    if (folder) {
      input('folder').value = folder
      edits++
      edited.set('folder', edits)
    }
  }), notify)
  on('#install', 'click', guard(async () => {
    installing = true
    render(current())
    try {
      apply(await api().install())
    } finally {
      installing = false
      render(current())
    }
  }), notify)
  on('#revert', 'click', () => { fill(); showError() }, notify)
  on('#settings', 'submit', guard(async () => {
    const saved = current().settings
    const submitted = new Map(edited)
    const settings = withEdits(saved, {
      ...saved,
      name: input('serverName').value, map: choice('mapChoice').value,
      slots: input('maxPlayers').valueAsNumber, port: input('port').valueAsNumber,
      lan: choice('access').value === 'lan', folder: input('folder').value
    }, submitted.keys())
    // The fields stay usable while it saves; edits made meanwhile stay in the form, still unsaved. The fields this
    // save stored are no longer edits, so a later change from another tab shows in them again.
    if (!await saveForm(async () => apply(await api().save(settings)), () => edits, () => fill())) {
      settle(edited, submitted)
      fill(true)
    }
    notify('Settings saved.')
  }), notify)
  onSelect(panel => { if (panel === 'settings') fill(true) })
}

export function render(data: AppData): void {
  const active = isActive(data.state.status)
  fill(true)
  for (const id of startup) $<HTMLInputElement | HTMLSelectElement>('#' + id).disabled = active || installing
  $('#live').hidden = !active
  $('#install').hidden = data.installed && !installing
  $('#install').textContent = installing ? 'Installing…' : 'Install engine'
  $('#engineState').textContent = data.installed ? 'Engine and CS server module installed.' :
    installing ? 'Downloading and verifying files…' : 'Downloads the engine and CS module from GitHub.'
  $<HTMLButtonElement>('#browse').disabled = active || installing
  for (const button of $$<HTMLButtonElement>('#settings .actions button')) button.disabled = installing
  $<HTMLButtonElement>('#install').disabled = installing
}
