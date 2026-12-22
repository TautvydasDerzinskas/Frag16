// The dock on the right: status lamp, name, address, Start/Stop, capacity and network. Also the header's controls
// that go with them: Hide, the address in a browser, and Play where Frag16 Server serves the play page.
import { $, on } from '../dom.ts'
import { toggleClick } from '../forms.ts'
import { notify } from '../notify.ts'
import { capacityLabel } from '../settings-view.ts'
import { type AppData, current, needsSetup } from '../store.ts'
import { select } from '../tabs.ts'
import { capacity, listingView, networkLabel, pageAddress, playButton, toggle } from '../view.ts'

const api = () => window.frag16
let playPage: string | null = null
/** A Start or Stop call is on its way. */
let calling = false

export function init(data: AppData): void {
  const hide = $<HTMLButtonElement>('#hide')
  hide.hidden = !data.hasTray
  hide.title = api().mac ? 'Hide to the menu bar' : 'Hide to the system tray'
  on('#hide', 'click', () => api().hide(), notify)
  const copy = async () => {
    await api().copy('address')
    notify('Server address copied')
  }
  on('#address', 'click', copy, notify)
  // In a browser the address stays in the header on every tab, as on a phone the dock shows only with the Server tab.
  $('#headerAddress').hidden = !api().web
  on('#headerAddress', 'click', copy, notify)
  const play = $<HTMLButtonElement>('#play')
  void api()
    .playPage()
    .then(page => {
      playPage = page
      play.hidden = !page
    })
  on('#play', 'click', () => void (playPage && window.open(playPage, '_blank', 'noopener')), notify)
  const click = toggleClick({
    open: panel => select(panel, true),
    start: () => api().start(),
    stop: () => api().stop(),
    lock: locked => {
      calling = locked
      render(current())
    }
  })
  on('#toggle', 'click', () => click(toggle(current().state.status, needsSetup(current()))), notify)
}

export function render(data: AppData): void {
  const { state, settings } = data
  const status = $('#status')
  status.textContent = state.status
  status.dataset.status = state.status
  const name = $('#name')
  name.textContent = state.name || settings.name
  name.title = name.textContent
  const address = api().web ? pageAddress(data.address, location.hostname) : data.address
  $('#address span').textContent = address
  $('#headerAddress span').textContent = address
  const play = $<HTMLButtonElement>('#play')
  Object.assign(play, playButton(state.status))
  const view = toggle(state.status, needsSetup(data))
  const button = $<HTMLButtonElement>('#toggle')
  button.disabled = view.disabled || calling
  button.dataset.action = view.action
  $('#toggle use').setAttribute('href', '#' + view.icon)
  $('#toggle span').textContent = view.label
  const players = state.players ?? 0
  const slots = state.slots || settings.slots
  $('#capacityText').textContent = capacityLabel(state, slots)
  const bar = $('#capacity')
  bar.classList.toggle('full', players >= slots)
  $('#capacity i').style.width = capacity(players, slots) + '%'
  $('#networkType').textContent = networkLabel(settings, api().web)
  const listing = listingView(data.listing, state)
  const line = $('#listing')
  line.hidden = !listing
  line.textContent = listing?.text ?? ''
  line.classList.toggle('problem', !!listing?.problem)
}
