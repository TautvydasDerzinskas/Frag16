// The container's settings window: how the page looks, the game files and map pack every server shares, the ports Docker
// has to publish, the admin lock and updates.
import { type GameId, GAMES } from '../../shared/games.ts'
import { $, copyText, element, errorMessage, on } from '../dom.ts'
import { renderPack } from '../map-pack-view.ts'
import { notify } from '../notify.ts'
import { fleetApi } from './api.ts'
import { type ListData, setDownloading, setFleet } from './store.ts'
import { countLine, gameDataView, publishNote, publishText } from './view.ts'

type Row = { root: HTMLElement; text: HTMLElement; bar: HTMLElement; button: HTMLButtonElement }

/** Each game's row under Game files: its name, the state of its files, and the button that downloads them. */
const rows = new Map<GameId, Row>()

async function download(game: GameId): Promise<void> {
  setDownloading(game)
  try {
    setFleet(await fleetApi.downloadGame(game))
  } catch (error) {
    notify(errorMessage(error))
  } finally {
    setDownloading(null)
  }
}

function row(id: GameId): Row {
  const { name, files } = GAMES[id]
  const root = element('div', undefined, 'setting')
  const words = element('span', name, 'name')
  const text = element('small')
  text.setAttribute('role', 'status')
  const bar = element('span', undefined, 'bar')
  bar.hidden = true
  bar.append(element('i'))
  words.append(text, bar)
  const button = element('button', files.download.label, 'btn primary')
  button.type = 'button'
  button.hidden = true
  button.addEventListener('click', () => void download(id))
  root.append(words, button)
  return { root, text, bar, button }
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
  for (const id of Object.keys(GAMES) as GameId[]) rows.set(id, row(id))
  $('#gameDataRows').replaceChildren(...[...rows.values()].map(item => item.root))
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
  for (const [id, { root, text, bar, button }] of rows) {
    const game = GAMES[id]
    const view = gameDataView(game, fleet.gameData[id], progress)
    const busy = downloading === id && view.tone === 'missing'
    root.dataset.tone = busy ? 'busy' : view.tone
    text.textContent = busy ? game.files.download.starting : view.text
    button.hidden = !view.download || busy
    bar.hidden = view.share === undefined
    $('i', bar).style.width = `${view.share ?? 0}%`
  }

  $('#publish').textContent = publishText(fleet)
  const note = publishNote(fleet)
  const line = $('#publishNote')
  line.textContent = note.text
  line.dataset.tone = note.tone
}
