// The Maps tab: the rotation pool, its order and minutes per map.
import type { PoolEntry } from '../../shared/types.ts'
import { $, $$, element, on } from '../dom.ts'
import { notify } from '../notify.ts'
import { type AppData, apply, current } from '../store.ts'
import { isBusy } from '../view.ts'

const api = () => window.outpost

function addRow({ map, minutes }: PoolEntry): void {
  const row = element('li')
  const choice = element('select', undefined, 'field mono')
  choice.ariaLabel = 'Map in rotation'
  choice.replaceChildren(...current().maps.map(name => new Option(name, name)))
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

export function init({ settings }: AppData): void {
  settings.pool.forEach(addRow)
  $<HTMLInputElement>('#rotate').checked = settings.rotate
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

export function render({ state }: AppData): void {
  $<HTMLButtonElement>('#savePool').disabled = isBusy(state.status)
}
