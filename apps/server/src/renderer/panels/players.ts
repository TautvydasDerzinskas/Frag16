// The Players section: who is on, their role, and for each a menu of what the host can do to them (design/admin-menu.html,
// option E). The menu goes a level deeper for a role, a team or a ban length; Esc goes back up, then closes it.
import type { AdminAction, Player } from '../../shared/types.ts'
import { actionNote, canAct, type MenuLevel, menuBack, playerMenu, roleNames } from '../admins-view.ts'
import { $, $$, element, errorMessage } from '../dom.ts'
import { duration } from '../format.ts'
import { notify } from '../notify.ts'
import type { AppData } from '../store.ts'
import { onSelect } from '../nav.ts'
import { slotStrip } from '../settings-view.ts'
import { rosterEmpty } from '../view.ts'

const api = () => window.frag16
const menu = () => $('#playerMenu')
/** The player whose menu is open, at which level. Rows are rebuilt with every update, so it's kept by user ID. */
let open: { player: Player & { userid: number }; level: MenuLevel } | undefined

const trigger = (userid: number) =>
  document.querySelector<HTMLButtonElement>(`#roster button.more[data-userid="${userid}"]`)

function close(focus = true): void {
  const userid = open?.player.userid
  open = undefined
  if (menu().matches(':popover-open')) menu().hidePopover()
  for (const button of $$<HTMLButtonElement>('#roster button.more')) button.setAttribute('aria-expanded', 'false')
  if (focus && userid !== undefined) trigger(userid)?.focus()
}

function place(): void {
  const button = open && trigger(open.player.userid)
  if (!button) return close(false)
  const box = button.getBoundingClientRect()
  const node = menu()
  const below = box.bottom + 2 + node.offsetHeight <= innerHeight
  node.style.top = `${below ? box.bottom + 2 : Math.max(4, box.top - 2 - node.offsetHeight)}px`
  node.style.left = `${Math.max(4, Math.min(box.right - node.offsetWidth, innerWidth - node.offsetWidth - 4))}px`
}

function items(): HTMLButtonElement[] {
  return $$<HTMLButtonElement>('[role="menuitem"]:not(:disabled)', menu())
}

/** Fills the menu for the open player at their level, and focuses its first item. */
function draw(focus = true): void {
  if (!open) return
  const { player, level } = open
  const { title, items: entries, back } = playerMenu(player, level)
  const heading = element('div', undefined, 'menu-title')
  heading.id = 'playerMenuTitle'
  if (back) {
    const up = element('button', '‹', 'back')
    up.type = 'button'
    up.setAttribute('aria-label', 'Back')
    up.addEventListener('click', () => go('root'))
    heading.append(up)
  }
  heading.append(element('span', title))
  const buttons = entries.map(entry => {
    const item = element('button', entry.label, entry.danger ? 'item danger' : 'item')
    item.type = 'button'
    item.setAttribute('role', 'menuitem')
    item.tabIndex = -1
    item.disabled = !!entry.disabled
    if (entry.disabled) item.append(element('span', 'now', 'now'))
    if (entry.open) {
      item.setAttribute('aria-haspopup', 'menu')
      item.append(element('span', '›', 'next'))
      const next = entry.open
      item.addEventListener('click', () => go(next))
    } else if (entry.action) {
      const action = entry.action
      item.addEventListener('click', () => void act(action, player.name))
    }
    return item
  })
  menu().replaceChildren(heading, ...buttons)
  place()
  if (focus) items()[0]?.focus()
}

function go(level: MenuLevel): void {
  if (!open) return
  open = { ...open, level }
  draw()
}

async function act(action: AdminAction, name: string): Promise<void> {
  close()
  try {
    await api().adminAction(action)
    notify(actionNote(action, name))
  } catch (error) {
    notify(errorMessage(error))
  }
}

function toggle(player: Player & { userid: number }): void {
  if (open?.player.userid === player.userid) return close()
  open = { player, level: 'root' }
  menu().showPopover()
  for (const button of $$<HTMLButtonElement>('#roster button.more')) {
    button.setAttribute('aria-expanded', String(button.dataset.userid === String(player.userid)))
  }
  draw()
}

export function init(): void {
  const node = menu()
  node.addEventListener('keydown', event => {
    const list = items()
    const index = list.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      const level = open && menuBack(open.level)
      if (level) go(level)
      else close()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      list[(index + step + list.length) % list.length]?.focus()
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      list[event.key === 'Home' ? 0 : list.length - 1]?.focus()
    } else if (
      (event.key === 'ArrowRight' && list[index]?.getAttribute('aria-haspopup')) ||
      (event.key === 'ArrowLeft' && open?.level !== 'root')
    ) {
      event.preventDefault()
      if (event.key === 'ArrowLeft') go('root')
      else list[index]?.click()
    } else if (event.key === 'Tab') {
      close(false)
    }
  })
  // A press anywhere else closes it, as does the window moving under it.
  document.addEventListener('pointerdown', event => {
    if (open && !node.contains(event.target as Node) && !(event.target as Element).closest?.('#roster button.more'))
      close(false)
  })
  addEventListener('resize', () => {
    if (open) close(false)
  })
  onSelect(panel => {
    if (panel !== 'roster' && open) close(false)
  })
}

function row(player: Player, online: boolean): HTMLTableRowElement {
  const node = element('tr')
  const role = element('td', undefined, 'role')
  if (player.role) role.append(element('span', roleNames[player.role], `badge role-${player.role}`))
  else role.append(element('span', player.bot || player.seconds < 0 ? 'Bot' : '', 'muted'))
  const actions = element('td', undefined, 'more')
  if (online && canAct(player)) {
    const more = element('button', '⋯', 'btn sm more')
    more.type = 'button'
    more.dataset.userid = String(player.userid)
    more.setAttribute('aria-haspopup', 'menu')
    more.setAttribute('aria-expanded', String(open?.player.userid === player.userid))
    more.setAttribute('aria-controls', 'playerMenu')
    more.setAttribute('aria-label', `Actions for ${player.name}`)
    more.addEventListener('click', () => toggle(player))
    actions.append(more)
  }
  node.append(
    element('td', player.name),
    role,
    element('td', player.score, 'num'),
    element('td', player.seconds < 0 ? 'Bot' : duration(player.seconds), 'num'),
    actions
  )
  return node
}

export function render({ state, settings }: AppData): void {
  $('#crowd').replaceChildren(
    ...slotStrip(state, state.slots || settings.slots).map(slot => element('i', undefined, slot))
  )
  const roster = state.roster ?? []
  const online = state.status === 'Online'
  const empty = $('#empty')
  empty.hidden = roster.length > 0
  empty.textContent = rosterEmpty(state)
  $('#roster table').hidden = !roster.length
  // The focused ⋯ button keeps its focus across the rebuild.
  const focused = (document.activeElement as HTMLElement | null)?.dataset?.userid
  $('#roster tbody').replaceChildren(...roster.map(player => row(player, online)))
  if (focused) trigger(Number(focused))?.focus()
  if (open) {
    const still = roster.find(player => player.userid === open?.player.userid)
    if (!online || !still || !canAct(still)) close(false)
    else {
      // The menu follows the player's new role, and its button's new place.
      const changed = still.role !== open.player.role
      open = { ...open, player: still }
      if (changed) draw(menu().contains(document.activeElement))
      else place()
    }
  }
}
