// The Settings tab's sections: a tablist of General, Game rules, Bots and Admins, moved through with the arrows. A column on
// desktops, a row on phones.
import { $, $$ } from '../dom.ts'
import { phoneQuery, sectionStep } from '../settings-view.ts'

export const sections = ['general', 'rules', 'bots', 'admins'] as const
export type Section = (typeof sections)[number]

const isSection = (value: string | undefined): value is Section => sections.includes(value as Section)
const listeners = new Set<(section: Section) => void>()
let selected: Section = 'general'

export const currentSection = (): Section => selected

export function onSection(listener: (section: Section) => void): void {
  listeners.add(listener)
}
const tabs = () => $$<HTMLButtonElement>('.sections [role="tab"]')

export function selectSection(section: Section, focus = false): void {
  for (const tab of tabs()) {
    const active = tab.dataset.section === section
    tab.setAttribute('aria-selected', String(active))
    tab.tabIndex = active ? 0 : -1
    if (active && focus) tab.focus()
  }
  for (const id of sections) $('#' + id).hidden = id !== section
  // Admins apply at once, so the settings form's Save and Revert don't belong to it.
  $('#settings > .actions').hidden = section === 'admins'
  selected = section
  for (const listener of listeners) listener(section)
}

export function initSections(): void {
  for (const tab of tabs()) {
    tab.addEventListener('click', () => {
      if (isSection(tab.dataset.section)) selectSection(tab.dataset.section)
    })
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
  // A field in a hidden section can't show its error, so the browser would refuse to save without saying why. Checking
  // the form fires `invalid` on each failing field before the browser reports the first: show that field's section.
  let shown = false
  $('#settings').addEventListener(
    'invalid',
    event => {
      const section = event.target instanceof Element ? event.target.closest('[role="tabpanel"]')?.id : undefined
      if (shown || !isSection(section)) return
      shown = true
      setTimeout(() => {
        shown = false
      })
      selectSection(section)
    },
    true
  )
  selectSection('general')
}
