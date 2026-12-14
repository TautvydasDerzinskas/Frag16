// The Server tab: map, players, uptime and next map, with the latest console lines.
import { $, on } from '../dom.ts'
import { pickOrRevert } from '../forms.ts'
import { notify } from '../notify.ts'
import { type AppData, apply, current } from '../store.ts'
import { duration } from '../format.ts'
import { fillMaps } from '../map-select.ts'
import { modeOf } from '../../shared/modes.ts'
import { isActive, isBusy, nextMap, uptime } from '../view.ts'

const api = () => window.frag16

export function init({ maps, settings }: AppData): void {
  const select = $<HTMLSelectElement>('#map')
  fillMaps(select, maps, modeOf(settings))
  select.value = settings.map
  on(
    '#map',
    'change',
    async () => {
      const data = current()
      // render() leaves a focused selector alone, so a failed change puts the saved map back itself.
      await pickOrRevert(select, data.state.map || data.settings.map, async map => {
        if (isActive(data.state.status)) await api().changeMap(map)
        else apply(await api().save({ ...data.settings, map }))
      })
    },
    notify
  )
}

export function render({ state, settings, maps }: AppData): void {
  const select = $<HTMLSelectElement>('#map')
  select.disabled = isBusy(state.status)
  if (document.activeElement !== select) {
    fillMaps(select, maps, modeOf(settings))
    select.value = state.map || settings.map
  }
  $('#players').textContent = String(state.players ?? 0)
  $('#slots').textContent = String(state.slots || settings.slots)
  tick(state, settings.rotate)
}

/** The clocks: uptime and the next map's countdown. Called every second while the window shows. */
export function tick(state = current().state, rotate = current().settings.rotate): void {
  const now = Date.now()
  $('#uptime').textContent = duration(uptime(state, now))
  $('#next').textContent = nextMap(state, rotate, now)
}
