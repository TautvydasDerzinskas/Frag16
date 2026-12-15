// The list's dock and status bar: what the container's servers share. How many there are, the game data every one of
// them reads (and its download), and the ports Docker has to publish for them.
import { $, copyText, errorMessage, on } from '../dom.ts'
import { renderPack } from '../map-pack-view.ts'
import { notify } from '../notify.ts'
import { fleetApi } from './api.ts'
import { type ListData, setDownloading, setFleet } from './store.ts'
import { addBlock, countLine, gameDataView, playersLine, publishNote, publishText } from './view.ts'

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

export function init(add: () => void): void {
  for (const id of ['#addServer', '#addRow', '#addTop']) $(id).addEventListener('click', add)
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
  $('#copyPorts').addEventListener('click', () =>
    copyText($('#publish').textContent ?? '').then(
      () => notify('Ports copied'),
      error => notify(errorMessage(error))
    )
  )
}

export function render({ fleet, progress, downloading }: ListData): void {
  const count = countLine(fleet)
  $('#containerLine').textContent = count
  $('#countInfo').textContent = count
  $('#serversLine').textContent = count
  $('#serverCount').textContent = String(fleet.servers.length)
  $('#playersInfo').textContent = playersLine(fleet.servers)

  const blocked = addBlock(fleet)
  for (const id of ['#addServer', '#addRow', '#addTop']) {
    const button = $<HTMLButtonElement>(id)
    button.disabled = !!blocked
    button.title = blocked ?? 'Add a server'
  }
  $('#nextPort').textContent = blocked ?? `${fleet.nextPort} is the next free port`

  renderPack(fleet.mapPack)
  const game = gameDataView(fleet.gameData, fleet.folder, progress)
  const busy = downloading && game.tone === 'missing'
  $('#gameData').dataset.tone = busy ? 'busy' : game.tone
  $('#gameDataText').textContent = busy ? 'Starting Steam…' : game.text
  $('#downloadGame').hidden = !game.download || busy
  const bar = $('#gameDataBar')
  bar.hidden = game.share === undefined
  $('i', bar).style.width = `${game.share ?? 0}%`
  $('#gameInfo').textContent = fleet.gameData.found
    ? `Game data in ${fleet.folder}, shared by every server`
    : 'No game data yet'

  $('#publish').textContent = publishText(fleet)
  const note = publishNote(fleet)
  const line = $('#publishNote')
  line.textContent = note.text
  line.dataset.tone = note.tone
}
