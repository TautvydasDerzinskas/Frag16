// The Docker page's dock (design/server-glass.html, Stage): the container's servers as pictures of their modes, grouped
// by game, with the one on the stage marked. The left and right arrow keys go from one to the next.
import { GAMES } from '../../shared/games.ts'
import type { FleetServer } from '../../shared/types.ts'
import { $, $$, element } from '../dom.ts'
import { tile } from '../wall.ts'
import type { ListData } from './store.ts'
import { addBlock, dockLabel, neighbour } from './view.ts'

/** What the arrow keys already move in. */
const OWN_ARROWS = 'input, select, textarea, [role="tablist"], [role="radiogroup"], [role="menu"], .log'

let pick: ((id: number) => void) | undefined
let data: ListData | undefined

function item(server: FleetServer, selected: boolean): HTMLButtonElement {
  const node = element('button')
  node.type = 'button'
  node.dataset.id = String(server.id)
  node.dataset.status = server.status
  node.setAttribute('aria-pressed', String(selected))
  node.setAttribute('aria-label', dockLabel(server))
  node.title = dockLabel(server)
  const pic = element('span', undefined, 'pic')
  tile(pic, server.mode)
  const lamp = element('i', undefined, 'dot')
  lamp.dataset.status = server.status
  pic.append(lamp)
  node.append(pic, element('span', server.name, 'label'))
  node.addEventListener('click', () => pick?.(server.id))
  return node
}

export function init(options: { pick(id: number): void; add(): void }): void {
  pick = options.pick
  $('#addServer').addEventListener('click', options.add)
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || !data) return
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    const from = event.target as Element
    // Arrows belong to a field, a strip of tabs or a window while the host is in one.
    if (!step || document.querySelector('dialog[open]') || from.closest(OWN_ARROWS)) return
    const next = neighbour(data.fleet.servers, data.selected, step)
    if (next === undefined) return
    event.preventDefault()
    pick?.(next)
    // After the pick, so the button is the one drawn for it.
    document.querySelector<HTMLElement>(`#fleet [data-id="${next}"]`)?.focus()
  })
}

export function render(next: ListData): void {
  const moved = data?.selected !== next.selected
  data = next
  const { fleet, selected } = next
  const root = $('#fleet')
  // The focused button keeps its focus across the rebuild.
  const focused = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined
  const groups = Object.values(GAMES).flatMap(game => {
    const servers = fleet.servers.filter(server => server.game === game.id)
    if (!servers.length) return []
    const group = element('div', undefined, 'group-of')
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', game.name)
    group.append(...servers.map(server => item(server, server.id === selected)))
    return [group]
  })
  root.replaceChildren(...groups)
  if (focused) $$(`[data-id="${focused}"]`, root)[0]?.focus()
  if (moved) $$('[aria-pressed="true"]', root)[0]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  const add = $<HTMLButtonElement>('#addServer')
  const blocked = addBlock(fleet)
  add.disabled = !!blocked
  add.title = blocked ?? 'Add a server'
}
