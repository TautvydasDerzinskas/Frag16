// The server on the stage: its status, name, map, players and clocks, and its main buttons. The same in the desktop app
// and on the Docker page.
import { modeInfo, GAMES } from '../../shared/games.ts'
import { modeOf } from '../../shared/modes.ts'
import { $, on } from '../dom.ts'
import { duration } from '../format.ts'
import { pickOrRevert, toggleClick } from '../forms.ts'
import { fillMaps } from '../map-select.ts'
import { select } from '../nav.ts'
import { notify } from '../notify.ts'
import { capacityLabel } from '../settings-view.ts'
import { type AppData, apply, current, needsSetup } from '../store.ts'
import {
  hint,
  isActive,
  isBusy,
  listingView,
  networkLabel,
  nextMap,
  pageAddress,
  playButton,
  toggle,
  uptime
} from '../view.ts'
import { showWall } from '../wall.ts'

const api = () => window.frag16
/** A Start or Stop call is on its way. */
let calling = false
let playPage: string | null = null

export function init(setup: () => void): void {
  const copy = async () => {
    await api().copy('address')
    notify('Server address copied')
  }
  on('#address', 'click', copy, notify)
  const picker = $<HTMLSelectElement>('#map')
  on(
    '#map',
    'change',
    async () => {
      const data = current()
      // render() leaves a focused selector alone, so a failed change puts the saved map back itself.
      await pickOrRevert(picker, data.state.map || data.settings.map, async map => {
        if (isActive(data.state.status)) await api().changeMap(map)
        else apply(await api().save({ ...data.settings, map }))
      })
    },
    notify
  )
  // Opened straight from the press: a browser takes a window opened after a wait for a pop-up.
  on('#play', 'click', () => void (playPage && window.open(playPage, '_blank', 'noopener')), notify)
  void findPlayPage()
  const click = toggleClick({
    setup,
    watch: () => select('terminal', true),
    start: () => api().start(),
    stop: () => api().stop(),
    lock: locked => {
      calling = locked
      render(current())
    }
  })
  on('#toggle', 'click', () => click(toggle(current().state.status, needsSetup(current()))), notify)
}

/** Looks for the shown server's play page: the desktop app has none. */
export async function findPlayPage(): Promise<void> {
  playPage = await api().playPage()
  render(current())
}

export function render(data: AppData): void {
  const { state, settings, maps } = data
  const mode = modeOf(settings)
  showWall(mode)
  const status = $('#status')
  status.textContent = state.status
  status.dataset.status = state.status
  $('#modeLine').textContent = `${GAMES[settings.game].name}, ${modeInfo(mode).name}`
  const name = $('#name')
  name.textContent = state.name || settings.name
  name.title = name.textContent
  // A long name in smaller letters, so it takes the same room.
  name.classList.toggle('long', name.textContent.length > 22)

  const words = hint(state, { ...data, folder: settings.folder })
  const line = $('#hint')
  line.textContent = words ?? ''
  line.hidden = !words
  line.dataset.status = state.status

  const picker = $<HTMLSelectElement>('#map')
  picker.disabled = isBusy(state.status)
  if (document.activeElement !== picker) {
    fillMaps(picker, maps, mode)
    picker.value = state.map || settings.map
  }
  $('#players').textContent = capacityLabel(state, state.slots || settings.slots)

  const web = api().web
  $('#address span').textContent = web ? pageAddress(data.address, location.hostname) : data.address
  $('#networkType').textContent = networkLabel(settings, web)
  const listing = listingView(data.listing, state)
  const listed = $('#listing')
  listed.hidden = !listing
  listed.textContent = listing?.text ?? ''
  listed.classList.toggle('problem', !!listing?.problem)

  const play = $<HTMLButtonElement>('#play')
  play.hidden = !playPage
  Object.assign(play, playButton(state.status))
  const view = toggle(state.status, needsSetup(data))
  const button = $<HTMLButtonElement>('#toggle')
  button.disabled = view.disabled || calling
  button.dataset.action = view.action
  // One bright button at a time: Play while there's a game to join, Start or Set up until then.
  button.classList.toggle('primary', view.action !== 'stop')
  play.classList.toggle('primary', !play.disabled)
  $('#toggle use').setAttribute('href', '#' + view.icon)
  $('#toggle span').textContent = view.label
  tick(state, settings.rotate)
}

/** The clocks: uptime and the next map's countdown. Called every second while the window shows. */
export function tick(state = current().state, rotate = current().settings.rotate): void {
  const now = Date.now()
  $('#uptime').textContent = isActive(state.status) ? duration(uptime(state, now)) : '–'
  $('#next').textContent = nextMap(state, rotate, now)
}
