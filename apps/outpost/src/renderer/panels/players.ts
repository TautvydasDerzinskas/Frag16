// The Players tab.
import { $, element } from '../dom.ts'
import { duration } from '../format.ts'
import type { AppData } from '../store.ts'
import { rosterEmpty } from '../view.ts'

export function render({ state }: AppData): void {
  const list = state.roster ?? []
  const empty = $('#empty')
  empty.hidden = list.length > 0
  empty.textContent = rosterEmpty(state)
  $('#roster table').hidden = !list.length
  $('#roster tbody').replaceChildren(...list.map(player => {
    const row = element('tr')
    row.append(element('td', player.name), element('td', player.score, 'num'),
      element('td', player.seconds < 0 ? 'Bot' : duration(player.seconds), 'num'))
    return row
  }))
}
