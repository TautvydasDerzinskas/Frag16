// The container's settings window: how the page looks, the game files and map pack every server shares, the ports Docker
// has to publish, the admin lock and updates.
import { $, copyText, errorMessage, on } from '../dom.ts'
import { renderPack } from '../map-pack-view.ts'
import { notify } from '../notify.ts'
import { fleetApi } from './api.ts'
import { type ListData, setDownloading, setFleet } from './store.ts'
import { countLine, gameDataView, publishNote, publishText } from './view.ts'

async function download(): Promise<void> {
  setDownloading(true)
  try {
    setFleet(await fleetApi.downloadGame())
  } catch (error) {
    notify(errorMessage(error))
  } finally {
    setDownloading(false)
  }
}

export function init(): void {
  on(
    '#refreshMaps',
    'click',
    async () => {
      setFleet(await fleetApi.refreshMaps())
      notify('Map pack refreshed for all servers.')
    },
    notify
  )
  $('#downloadGame').addEventListener('click', () => void download())
  on(
    '#copyPorts',
    'click',
    async () => {
      await copyText($('#publish').textContent ?? '')
      notify('Ports copied')
    },
    notify
  )
}

export function render({ fleet, progress, downloading }: ListData): void {
  $('#containerLine').textContent = countLine(fleet)

  renderPack(fleet.mapPack)
  const game = gameDataView(fleet.gameData, fleet.folder, progress)
  const busy = downloading && game.tone === 'missing'
  $('#gameData').dataset.tone = busy ? 'busy' : game.tone
  $('#gameDataText').textContent = busy ? 'Starting Steam…' : game.text
  $('#downloadGame').hidden = !game.download || busy
  const bar = $('#gameDataBar')
  bar.hidden = game.share === undefined
  $('i', bar).style.width = `${game.share ?? 0}%`

  $('#publish').textContent = publishText(fleet)
  const note = publishNote(fleet)
  const line = $('#publishNote')
  line.textContent = note.text
  line.dataset.tone = note.tone
}
