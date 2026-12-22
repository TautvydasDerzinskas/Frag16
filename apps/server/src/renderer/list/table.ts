// The list's table (design/multi-server.html, option A): a row for each server with its status, mode, map, players and
// port, then Start or Stop, Play, Open and a menu to edit, duplicate or delete it. On a phone each row is a card
// (styles/_list.scss).
import { MODE_NAMES } from '../../shared/modes.ts'
import type { FleetServer } from '../../shared/types.ts'
import { $, $$, element, errorMessage, icon } from '../dom.ts'
import { notify } from '../notify.ts'
import { fleetApi, playLink, serverPage } from './api.ts'
import { type ListData, server as serverNow } from './store.ts'
import { addBlock, deleteBlock, detail, editBlock, playersText, playTitle, serverToggle } from './view.ts'

/** What the menu's items open: the add and edit window, and the delete check (dialog.ts). */
export type MenuActions = {
  edit(server: FleetServer): void
  duplicate(server: FleetServer): void
  remove(server: FleetServer): void
}

let actions: MenuActions | undefined
/** The server whose menu is open. Rows are rebuilt with every update, so it's kept by id. */
let open: number | undefined
/** Start and Stop calls on their way, by server id: the button waits for its answer. */
const pending = new Set<number>()
/** The Start or Stop button last pressed, by key: disabled while it waits, it gets its focus back after. */
let pressed: string | undefined

const menu = () => $('#serverMenu')
const trigger = (id: number) => document.querySelector<HTMLButtonElement>(`#serverRows button.more[data-id="${id}"]`)
const items = () => $$<HTMLButtonElement>('[role="menuitem"]:not(:disabled)', menu())

function close(focus = true): void {
  const id = open
  open = undefined
  if (menu().matches(':popover-open')) menu().hidePopover()
  for (const button of $$<HTMLButtonElement>('#serverRows button.more')) button.setAttribute('aria-expanded', 'false')
  if (focus && id !== undefined) trigger(id)?.focus()
}

/** Under its ⋯ button, or above it when there's no room below, and inside the window. */
function place(): void {
  const button = open === undefined ? null : trigger(open)
  if (!button) return close(false)
  const box = button.getBoundingClientRect()
  const node = menu()
  const below = box.bottom + 2 + node.offsetHeight <= innerHeight
  node.style.top = `${below ? box.bottom + 2 : Math.max(4, box.top - 2 - node.offsetHeight)}px`
  node.style.left = `${Math.max(4, Math.min(box.right - node.offsetWidth, innerWidth - node.offsetWidth - 4))}px`
}

function item(text: string, iconId: string, run: () => void, blocked?: string, danger = false): HTMLButtonElement {
  const node = element('button', undefined, danger ? 'item danger' : 'item')
  node.type = 'button'
  node.setAttribute('role', 'menuitem')
  node.tabIndex = -1
  node.append(icon(iconId), element('span', text, 'label'))
  if (blocked) {
    node.disabled = true
    node.append(element('small', blocked, 'now'))
  }
  node.addEventListener('click', () => {
    close()
    run()
  })
  return node
}

/** Fills the menu for the open server, and focuses its first item. */
function draw(data: ListData, focus: boolean): void {
  const server = open === undefined ? undefined : serverNow(open)
  if (!server || !actions) return close(false)
  const { edit, duplicate, remove } = actions
  const heading = element('div', undefined, 'menu-title')
  heading.id = 'serverMenuTitle'
  heading.append(element('span', server.name))
  const full = addBlock(data.fleet)
  menu().replaceChildren(
    heading,
    item('Edit name, mode, port…', 'i-pen', () => edit(server), editBlock(server)),
    item('Duplicate', 'i-dup', () => duplicate(server), full && 'list full'),
    element('hr'),
    item('Delete…', 'i-trash', () => remove(server), deleteBlock(server, data.fleet.servers), true)
  )
  place()
  if (focus) items()[0]?.focus()
}

function toggleMenu(data: ListData, id: number): void {
  if (open === id) return close()
  open = id
  menu().showPopover()
  for (const button of $$<HTMLButtonElement>('#serverRows button.more'))
    button.setAttribute('aria-expanded', String(button.dataset.id === String(id)))
  draw(data, true)
}

const byKey = (key: string) => document.querySelector<HTMLElement>(`#serverRows [data-key="${key}"]`)

/** Puts focus back on the pressed button once it's enabled, unless the host has moved on to something else. */
function refocus(): void {
  if (!pressed) return
  const active = document.activeElement
  const button = byKey(pressed)
  const waiting = !!button?.matches(':disabled')
  const moved = !!active && active !== document.body && active !== button
  if (!moved && !waiting) button?.focus()
  if (moved || !waiting) pressed = undefined
}

async function startStop(server: FleetServer, action: 'start' | 'stop', button: HTMLButtonElement): Promise<void> {
  if (pending.has(server.id)) return
  pending.add(server.id)
  pressed = button.dataset.key
  button.disabled = true
  try {
    await (action === 'start' ? fleetApi.start(server.id) : fleetApi.stop(server.id))
  } catch (error) {
    notify(errorMessage(error))
  } finally {
    pending.delete(server.id)
    // The answer may come before the news, or the news before it: the row catches up with whichever is last.
    const latest = byKey(`toggle-${server.id}`) as HTMLButtonElement | null
    if (latest) latest.disabled = serverToggle(serverNow(server.id) ?? server).disabled
    refocus()
  }
}

function link(text: string, href: string | undefined, className: string, key: string): HTMLAnchorElement {
  const node = element('a', undefined, className)
  node.dataset.key = key
  node.append(element('span', text))
  if (href) node.href = href
  else node.setAttribute('aria-disabled', 'true')
  return node
}

function row(server: FleetServer, data: ListData): HTMLTableRowElement {
  const node = element('tr')
  node.dataset.id = String(server.id)
  node.dataset.mode = server.mode

  const lamp = element('span', undefined, 'lamp dot')
  lamp.dataset.status = server.status
  lamp.setAttribute('role', 'img')
  lamp.setAttribute('aria-label', server.status)
  lamp.title = server.status
  const name = element('b')
  name.append(lamp, element('span', server.name, 'name'))
  const mode = element('span', undefined, 'mode')
  const mark = icon(`mode-${server.mode}`)
  mark.classList.add('mi')
  mode.append(mark, MODE_NAMES[server.mode])
  const line = element('small')
  line.append(mode)
  const why = detail(server)
  if (why) {
    const note = element('span', `· ${why}`, server.status === 'Failed' ? 'why' : 'listed')
    note.title = why
    line.append(note)
  }
  const who = element('td', undefined, 'who')
  who.append(name, line)

  const map = element('td', server.map, 'map mono')
  map.classList.toggle('muted', server.status !== 'Online')
  const { count, of } = playersText(server)
  const players = element('td', count, 'num players')
  players.append(element('span', of, 'muted'))
  players.setAttribute('aria-label', `${count === '–' ? 'No' : count} players of ${server.slots}`)
  const port = element('td', server.port, 'num mono port')

  const view = serverToggle(server)
  const toggle = element('button', undefined, `btn sm ${view.action}`)
  toggle.type = 'button'
  toggle.dataset.key = `toggle-${server.id}`
  toggle.append(icon(view.action === 'stop' ? 'i-stop' : 'i-play'), view.label)
  toggle.disabled = view.disabled || pending.has(server.id)
  toggle.title = view.title
  toggle.addEventListener('click', () => void startStop(server, view.action, toggle))

  const buttons = element('div', undefined, 'ac')
  buttons.append(toggle)
  if (data.play) {
    const play = link(
      'Play',
      server.status === 'Online' ? playLink(server.id) : undefined,
      'btn sm',
      `play-${server.id}`
    )
    play.prepend(icon('i-aim'))
    play.target = '_blank'
    play.rel = 'noreferrer'
    play.title = playTitle(server)
    buttons.append(play)
  }
  const openPage = link('Open', serverPage(server.id), 'btn sm primary open', `open-${server.id}`)
  openPage.append(icon('i-next'))
  openPage.title = `${server.name}'s console, players, maps, plugins and settings`
  const more = element('button', undefined, 'btn sm more')
  more.type = 'button'
  more.dataset.id = String(server.id)
  more.dataset.key = `more-${server.id}`
  more.append(icon('i-dots'))
  more.setAttribute('aria-haspopup', 'menu')
  more.setAttribute('aria-controls', 'serverMenu')
  more.setAttribute('aria-expanded', String(open === server.id))
  more.setAttribute('aria-label', `More for ${server.name}`)
  more.addEventListener('click', () => toggleMenu(data, server.id))
  buttons.append(openPage, more)
  const cell = element('td', undefined, 'acts')
  cell.append(buttons)

  node.append(who, map, players, port, cell)
  return node
}

export function init(menuActions: MenuActions): void {
  actions = menuActions
  const node = menu()
  node.addEventListener('keydown', event => {
    const list = items()
    const index = list.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      list[(index + step + list.length) % list.length]?.focus()
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      list[event.key === 'Home' ? 0 : list.length - 1]?.focus()
    } else if (event.key === 'Tab') {
      close(false)
    }
  })
  // A press anywhere else closes it, as does the window changing size under it.
  document.addEventListener('pointerdown', event => {
    if (
      open !== undefined &&
      !node.contains(event.target as Node) &&
      !(event.target as Element).closest?.('button.more')
    )
      close(false)
  })
  addEventListener('resize', () => {
    if (open !== undefined) close(false)
  })
}

export function render(data: ListData): void {
  const { servers } = data.fleet
  // The focused button keeps its focus across the rebuild.
  const focused = (document.activeElement as HTMLElement | null)?.dataset?.key
  $('#serverRows').replaceChildren(...servers.map(server => row(server, data)))
  if (focused) {
    const button = byKey(focused)
    if (button?.matches(':disabled')) pressed = focused
    else button?.focus()
  }
  refocus()
  if (open !== undefined) draw(data, menu().contains(document.activeElement))
}
