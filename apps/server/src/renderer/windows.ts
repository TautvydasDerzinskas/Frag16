// The glass windows: dialogs that close by their buttons, Escape or a press outside, and ones with pages listed on the
// left (the app's or container's settings).
import { $, $$ } from './dom.ts'
import { sectionStep } from './settings-view.ts'

/** Opens a window, unless it's open. */
export function openWindow(dialog: HTMLDialogElement): void {
  if (!dialog.open) dialog.showModal()
}

/** Closes a window on its close buttons and, unless `strict`, on a press outside it. Escape is the browser's. */
export function closable(dialog: HTMLDialogElement, strict = false): void {
  for (const button of $$('[data-close]', dialog)) button.addEventListener('click', () => dialog.close())
  if (strict) return
  // The press has to start outside too: selecting text in a field and letting go outside must not close it.
  let outside = false
  dialog.addEventListener('pointerdown', event => {
    outside = event.target === dialog && !inside(dialog, event)
  })
  dialog.addEventListener('click', event => {
    if (outside && event.target === dialog && !inside(dialog, event)) dialog.close()
  })
}

const inside = (dialog: HTMLElement, { clientX: x, clientY: y }: MouseEvent): boolean => {
  const box = dialog.getBoundingClientRect()
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}

export type PagedWindow = {
  dialog: HTMLDialogElement
  open(page: string): void
  /** The page that shows now, or undefined while the window is closed. */
  page(): string | undefined
  /** Called as a page comes into view. */
  onPage(listener: (page: string) => void): void
  onClose(listener: () => void): void
}

/** A window whose pages are listed on its left: each [data-page] tab shows the panel of the same page. */
export function pagedWindow(id: string): PagedWindow {
  const dialog = $<HTMLDialogElement>(id)
  const listeners = new Set<(page: string) => void>()
  const tabs = $$<HTMLButtonElement>('[role="tab"][data-page]', dialog)
  const panels = $$('.scroll[data-page]', dialog)
  let shown = tabs[0]?.dataset.page ?? ''
  const show = (page: string) => {
    shown = page
    for (const tab of tabs) {
      const active = tab.dataset.page === page
      tab.setAttribute('aria-selected', String(active))
      tab.tabIndex = active ? 0 : -1
      if (active) $('.pane > .head h2', dialog).textContent = tab.textContent?.trim() ?? ''
    }
    for (const panel of panels) panel.hidden = panel.dataset.page !== page
    if (dialog.open) for (const listener of listeners) listener(page)
  }
  for (const tab of tabs) tab.addEventListener('click', () => show(tab.dataset.page ?? shown))
  $('.pages', dialog).addEventListener('keydown', event => {
    const list = tabs.filter(tab => !tab.hidden)
    const index = list.findIndex(tab => tab === document.activeElement)
    const next = index < 0 ? undefined : sectionStep(event.key, index, list.length)
    if (next === undefined) return
    event.preventDefault()
    show(list[next]?.dataset.page ?? shown)
    list[next]?.focus()
  })
  closable(dialog)
  show(shown)
  return {
    dialog,
    open(page) {
      openWindow(dialog)
      show(page)
      tabs.find(tab => tab.dataset.page === page)?.focus()
    },
    page: () => (dialog.open ? shown : undefined),
    onPage: listener => void listeners.add(listener),
    onClose: listener => dialog.addEventListener('close', listener)
  }
}
