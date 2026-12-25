// The Maps tab: the rotation pool, its order and minutes per map. The rows show the saved rotation again whenever it or
// the maps on offer change.
import type { PoolEntry } from '../../shared/types.ts'
import { $, $$, element, on } from '../dom.ts'
import { fillMaps } from '../map-select.ts'
import { modeOf } from '../../shared/modes.ts'
import { notify } from '../notify.ts'
import { type AppData, apply, current } from '../store.ts'
import { isBusy } from '../view.ts'

const api = () => window.frag16

function addRow({ map, minutes }: PoolEntry): void {
  const row = element('li')
  const choice = element('select', undefined, 'field mono')
  choice.ariaLabel = 'Map in rotation'
  const { maps, settings } = current()
  fillMaps(choice, maps, modeOf(settings))
  choice.value = map
  const time = element('input', undefined, 'field')
  Object.assign(time, {
    type: 'number',
    min: 1,
    max: 180,
    required: true,
    value: String(minutes),
    ariaLabel: 'Minutes on map'
  })
  row.append(choice, time, element('span', 'min', 'muted'))
  for (const [title, text, move] of [
    ['Move up', '↑', () => row.previousElementSibling?.before(row)],
    ['Move down', '↓', () => row.nextElementSibling?.after(row)],
    ['Remove map', '×', () => row.remove()]
  ] as const) {
    const button = element('button', text, 'btn sm')
    Object.assign(button, { title, type: 'button', ariaLabel: title, onclick: move })
    row.append(button)
  }
  $('#pool').append(row)
}

/** The saved rotation and maps the rows show, so a save that changes them (a game mode change does) redraws them. */
let shown = ''

/** Shows the saved rotation, unless the rows show it already. */
function showPool({ settings, maps }: AppData): void {
  const key = JSON.stringify([settings.pool, settings.rotate, maps])
  if (key === shown) return
  shown = key
  $('#pool').replaceChildren()
  settings.pool.forEach(addRow)
  $<HTMLInputElement>('#rotate').checked = settings.rotate
}

/** Shows the saved rotation again, whatever was edited: the page shows another server now. */
export function reset(): void {
  shown = ''
}

export function init(data: AppData): void {
  showPool(data)
  on(
    '#add',
    'click',
    () => {
      const used = $$<HTMLSelectElement>('#pool select').map(select => select.value)
      const map = current().maps.find(name => !used.includes(name))
      if (!map) return notify('All maps are already in the rotation.')
      addRow({ map, minutes: 20 })
      $('#pool').scrollTop = $('#pool').scrollHeight
    },
    notify
  )
  on(
    '#rotation',
    'submit',
    async () => {
      const pool = $$('#pool > li').map(row => ({
        map: $<HTMLSelectElement>('select', row).value,
        minutes: $<HTMLInputElement>('input', row).valueAsNumber
      }))
      apply(await api().save({ ...current().settings, pool, rotate: $<HTMLInputElement>('#rotate').checked }))
      notify('Map rotation saved.')
    },
    notify
  )
}

export function render(data: AppData): void {
  showPool(data)
  $<HTMLButtonElement>('#savePool').disabled = isBusy(data.state.status)
}
