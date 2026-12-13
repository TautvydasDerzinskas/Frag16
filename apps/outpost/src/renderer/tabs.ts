// The tab strip: an ARIA tablist with arrow-key movement and Cmd/Ctrl+1–6 shortcuts.
import { $, $$ } from './dom.ts'

// The window's own tabs, not the Settings tab's sections, which are a tablist of their own.
const strip = '.tabs[role="tablist"]'

export const panels = ['server', 'terminal', 'roster', 'rotation', 'plugins', 'settings'] as const
export type Panel = (typeof panels)[number]

const isPanel = (value: string | undefined): value is Panel => panels.includes(value as Panel)
const listeners = new Set<(panel: Panel) => void>()
let selected: Panel = 'server'

export const currentPanel = (): Panel => selected

export function onSelect(listener: (panel: Panel) => void): void {
  listeners.add(listener)
}

export function select(panel: Panel, focus = false): void {
  selected = panel
  for (const tab of $$<HTMLButtonElement>(strip + ' [role="tab"]')) {
    const active = tab.dataset.panel === panel
    tab.setAttribute('aria-selected', String(active))
    tab.tabIndex = active ? 0 : -1
    if (active && focus) tab.focus()
  }
  for (const id of panels) $('#' + id).hidden = id !== panel
  for (const listener of listeners) listener(panel)
}

export function initTabs(): void {
  const tabs = $$<HTMLButtonElement>(strip + ' [role="tab"]')
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      if (isPanel(tab.dataset.panel)) select(tab.dataset.panel)
    })
  }
  $(strip).addEventListener('keydown', event => {
    const index = tabs.findIndex(tab => tab === document.activeElement)
    if (index < 0) return
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const panel = tabs[(next + tabs.length) % tabs.length]?.dataset.panel
    if (isPanel(panel)) select(panel, true)
  })
  document.addEventListener('keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
    const panel = panels[Number(event.key) - 1]
    if (!panel) return
    event.preventDefault()
    select(panel, true)
  })
  // Buttons elsewhere that open a tab, such as "Open console".
  for (const button of $$<HTMLButtonElement>('[data-open]')) {
    button.addEventListener('click', () => {
      if (isPanel(button.dataset.open)) select(button.dataset.open, true)
    })
  }
  select('server')
}
