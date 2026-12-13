// The Settings tab's sections: a vertical tablist of General, Game rules and Bots, moved through with the arrows.
import { $, $$ } from '../dom.ts'

export const sections = ['general', 'rules', 'bots'] as const
export type Section = (typeof sections)[number]

const isSection = (value: string | undefined): value is Section => sections.includes(value as Section)
const tabs = () => $$<HTMLButtonElement>('.sections [role="tab"]')

export function selectSection(section: Section, focus = false): void {
  for (const tab of tabs()) {
    const active = tab.dataset.section === section
    tab.setAttribute('aria-selected', String(active))
    tab.tabIndex = active ? 0 : -1
    if (active && focus) tab.focus()
  }
  for (const id of sections) $('#' + id).hidden = id !== section
}

export function initSections(): void {
  for (const tab of tabs()) {
    tab.addEventListener('click', () => { if (isSection(tab.dataset.section)) selectSection(tab.dataset.section) })
  }
  $('.sections').addEventListener('keydown', event => {
    const list = tabs()
    const index = list.findIndex(tab => tab === document.activeElement)
    if (index < 0) return
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: list.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const section = list[(next + list.length) % list.length]?.dataset.section
    if (isSection(section)) selectSection(section, true)
  })
  selectSection('general')
}
