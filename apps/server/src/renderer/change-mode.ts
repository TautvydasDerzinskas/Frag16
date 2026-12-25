// The Change mode window, for the server the page shows: another mode takes the place of the one it runs. A running
// server stops first, and starts again in the new mode.
import { modeInfo } from '../shared/games.ts'
import { modeOf, withMode } from '../shared/modes.ts'
import { $, errorMessage } from './dom.ts'
import { modeTiles, type ModeTiles } from './mode-tiles.ts'
import { notify } from './notify.ts'
import { type AppData, apply, current } from './store.ts'
import { isActive, switchView } from './view.ts'
import { closable, openWindow } from './windows.ts'

const api = () => window.frag16
const dialog = () => $<HTMLDialogElement>('#modeDialog')
let tiles: ModeTiles | undefined
let switching = false

function showError(message = ''): void {
  const box = $('#modeError')
  box.textContent = message
  box.hidden = !message
}

export function openModes(): void {
  showError()
  tiles?.set(modeOf(current().settings))
  openWindow(dialog())
  render(current())
}

async function change(): Promise<void> {
  const mode = tiles?.value()
  if (!mode || switching) return
  const running = isActive(current().state.status)
  switching = true
  render(current())
  try {
    if (running) await api().stop()
    const { settings } = current()
    apply(await api().save({ ...settings, amxx: { ...settings.amxx, plugins: withMode(settings.amxx.plugins, mode) } }))
    dialog().close()
    notify(`${settings.name} runs ${modeInfo(mode).name} now.`)
    if (running) await api().start()
  } catch (error) {
    // Once the window has closed, the error belongs in the toast.
    if (dialog().open) showError(errorMessage(error))
    else notify(errorMessage(error))
  } finally {
    switching = false
    render(current())
  }
}

export function init(): void {
  closable(dialog())
  tiles = modeTiles($('#modeTiles'), () => render(current()))
  $('#modeForm').addEventListener('submit', event => {
    event.preventDefault()
    void change()
  })
  for (const id of ['#heroMode', '#changeMode']) $(id).addEventListener('click', openModes)
}

export function render({ state, settings }: AppData): void {
  if (!dialog().open || !tiles) return
  const view = switchView(state.status, tiles.value() === modeOf(settings), switching)
  $('#modeNote').textContent = view.note
  const submit = $<HTMLButtonElement>('#modeSubmit')
  submit.textContent = view.label
  submit.disabled = view.disabled
  tiles.disable(switching)
}
