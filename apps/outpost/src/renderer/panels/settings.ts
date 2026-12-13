// The Settings tab: name, starting map, slots, network, port, engine and game data folder.
import { $, $$, errorMessage, on } from '../dom.ts'
import { saveForm } from '../forms.ts'
import { notify } from '../notify.ts'
import { type AppData, apply, current } from '../store.ts'
import { onSelect } from '../tabs.ts'
import { isActive } from '../view.ts'

const api = () => window.outpost
const input = (id: string) => $<HTMLInputElement>('#' + id)
const choice = (id: string) => $<HTMLSelectElement>('#' + id)
const startup = ['mapChoice', 'maxPlayers', 'port', 'access'] as const
let dirty = false
/** The host's edits so far, so a save that finishes late doesn't refill over newer ones. */
let edits = 0
let installing = false

function showError(message = ''): void {
  const box = $('#error')
  box.textContent = message
  box.hidden = !message
}

/** Puts the saved settings in the form, dropping unsaved edits. */
function fill(): void {
  const { settings } = current()
  input('serverName').value = settings.name
  choice('mapChoice').value = settings.map
  input('maxPlayers').value = String(settings.slots)
  input('port').value = String(settings.port)
  choice('access').value = settings.lan ? 'lan' : 'local'
  input('folder').value = settings.folder
  $('#warning').hidden = !settings.lan
  dirty = false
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
  $('#settings').addEventListener('input', () => { dirty = true; edits++ })
  choice('access').addEventListener('change', () => { $('#warning').hidden = choice('access').value !== 'lan' })
  on('#browse', 'click', guard(async () => {
    const folder = await api().browse()
    if (folder) {
      input('folder').value = folder
      dirty = true
      edits++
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
    const settings = {
      ...current().settings,
      name: input('serverName').value, map: choice('mapChoice').value,
      slots: input('maxPlayers').valueAsNumber, port: input('port').valueAsNumber,
      lan: choice('access').value === 'lan', folder: input('folder').value
    }
    // The fields stay usable while it saves; edits made meanwhile stay in the form, still unsaved.
    await saveForm(async () => apply(await api().save(settings)), () => edits, fill)
    notify('Settings saved.')
  }), notify)
  onSelect(panel => { if (panel === 'settings' && !dirty) fill() })
}

export function render(data: AppData): void {
  const active = isActive(data.state.status)
  if (!dirty) fill()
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
