// The Settings tab's sections: a tablist of General, Game rules and Bots, moved through with the arrows. A column on
// desktops, a row on phones.
import { $, $$ } from '../dom.ts'
import { phoneQuery, sectionStep } from '../settings-view.ts'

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
  const strip = $('.sections')
  strip.addEventListener('keydown', event => {
    const list = tabs()
    const index = list.findIndex(tab => tab === document.activeElement)
    if (index < 0) return
    const next = sectionStep(event.key, index, list.length)
    if (next === undefined) return
    event.preventDefault()
    const section = list[next]?.dataset.section
    if (isSection(section)) selectSection(section, true)
  })
  const phone = matchMedia(phoneQuery)
  const orient = () => strip.setAttribute('aria-orientation', phone.matches ? 'horizontal' : 'vertical')
  phone.addEventListener('change', orient)
  orient()
  selectSection('general')
}
