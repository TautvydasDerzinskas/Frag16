// The desktop app's Game files page: the engine, the folder with the game's files and Frag16's map pack. Each button
// works at once, apart from the settings form.
import { chooseFolder, download, downloading, installEngine } from '../downloads.ts'
import { $, on } from '../dom.ts'
import { renderPack } from '../map-pack-view.ts'
import { notify } from '../notify.ts'
import { engineView } from '../settings-view.ts'
import { type AppData, apply, currentProgress } from '../store.ts'
import { downloadLabel, isActive } from '../view.ts'

const api = () => window.frag16

export function init(): void {
  on('#install', 'click', installEngine, notify)
  on('#browse', 'click', chooseFolder, notify)
  on('#downloadGame', 'click', () => download('game', () => api().downloadGame()), notify)
  on(
    '#refreshMaps',
    'click',
    async () => {
      apply(await api().refreshMaps())
      notify('Map pack refreshed.')
    },
    notify
  )
}

export function render(data: AppData): void {
  const active = isActive(data.state.status)
  const busy = downloading()
  const engine = engineView(data, { active, downloading: busy === 'engine', other: !!busy })
  $('#engineState').textContent = engine.text
  const install = $<HTMLButtonElement>('#install')
  install.hidden = !engine.button
  install.textContent = engine.button?.label ?? ''
  install.disabled = engine.button?.disabled ?? true
  install.classList.toggle('primary', !!engine.button && !engine.button.disabled)

  const { gameData, settings } = data
  const progress = currentProgress()
  $('#folder').textContent = progress
    ? downloadLabel(progress)
    : settings.folder
      ? gameData.found
        ? settings.folder
        : `${settings.folder} has no game files. Choose another folder.`
      : 'Choose the folder that holds both valve and cstrike.'
  const browse = $<HTMLButtonElement>('#browse')
  browse.disabled = active || !!busy
  browse.title = active ? 'Stop the server to change the folder' : ''
  const steam = $<HTMLButtonElement>('#downloadGame')
  steam.hidden = !gameData.steam || gameData.found
  steam.disabled = active || !!busy || !!progress
  renderPack(data.mapPack)
}
