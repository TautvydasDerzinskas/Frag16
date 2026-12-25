// A server's sections, one shown at a time: the desktop app's dock, and in Docker the tabs beside the server's name and
// the Manage window's list. Every strip with [data-nav] is an ARIA tablist over the same panels, so they stay in step.
// Arrow keys move through a strip, and Cmd/Ctrl with a number opens a section from anywhere.
import type { Section } from '../shared/games.ts'
import { $, $$, element, icon } from './dom.ts'
import { sectionStep } from './settings-view.ts'

/** Each section's name and icon. Its panel has the section's id. */
export const SECTIONS: Readonly<Record<Section, { name: string; icon: string }>> = {
  roster: { name: 'Players', icon: 'i-people' },
  terminal: { name: 'Console', icon: 'i-prompt' },
  rotation: { name: 'Maps', icon: 'i-map' },
  rules: { name: 'Rules', icon: 'i-flag' },
  bots: { name: 'Bots', icon: 'i-bot' },
  plugins: { name: 'Plugins', icon: 'i-plug' },
  admins: { name: 'Admins', icon: 'i-shield' },
  general: { name: 'General', icon: 'i-gear' }
}

/** The sections that share the settings form, saved together. Admins apply at once, so Save doesn't belong to them. */
const FORM: readonly Section[] = ['general', 'rules', 'bots', 'admins']

const listeners = new Set<(section: Section) => void>()
let all: readonly Section[] = []
let selected: Section = 'roster'

const isSection = (value: string | undefined): value is Section => all.includes(value as Section)
const tabs = (strip: ParentNode = document) =>
  $$<HTMLButtonElement>(strip === document ? '[data-nav] [data-section]' : '[data-section]', strip)

export const currentSection = (): Section => selected

export function onSelect(listener: (section: Section) => void): void {
  listeners.add(listener)
}

/** Shows a section. With `focus`, its tab takes the focus, in the first strip that shows one. */
export function select(section: Section, focus = false): void {
  selected = section
  for (const tab of tabs()) {
    const active = tab.dataset.section === section
    tab.setAttribute('aria-selected', String(active))
    tab.tabIndex = active ? 0 : -1
  }
  // A strip without this section keeps one stop in the tab order: its first tab.
  for (const strip of $$('[data-nav]')) {
    const list = tabs(strip)
    if (list.length && !list.some(tab => tab.tabIndex === 0)) list[0]!.tabIndex = 0
  }
  for (const id of all) $('#' + id).hidden = id !== section
  $('#settings').hidden = !FORM.includes(section)
  $('#settings > .actions').hidden = section === 'admins'
  $('#sectionTitle').textContent = SECTIONS[section].name
  for (const listener of listeners) listener(section)
  if (focus) focusTab()
}

/** Focuses the shown section's tab, where one can be seen. */
export function focusTab(): void {
  tabs()
    .find(tab => tab.dataset.section === selected && tab.checkVisibility())
    ?.focus()
}

/** Puts a tab for each of these sections in a strip. */
function fill(strip: HTMLElement, sections: readonly Section[]): void {
  strip.replaceChildren(
    ...sections.map(section => {
      const { name, icon: iconId } = SECTIONS[section]
      const tab = element('button')
      tab.type = 'button'
      tab.dataset.section = section
      tab.setAttribute('role', 'tab')
      tab.setAttribute('aria-controls', section)
      const pic = element('span', undefined, 'pic')
      pic.append(icon(iconId))
      tab.append(pic, element('span', name, 'label'))
      tab.addEventListener('click', () => select(section))
      return tab
    })
  )
  strip.addEventListener('keydown', event => {
    const list = tabs(strip)
    const index = list.findIndex(tab => tab === document.activeElement)
    const next = index < 0 ? undefined : sectionStep(event.key, index, list.length)
    if (next === undefined) return
    event.preventDefault()
    // The page's own arrow keys, such as the Docker page's between servers, stay out of a strip's.
    event.stopPropagation()
    const section = list[next]?.dataset.section
    if (!isSection(section)) return
    select(section)
    list[next]?.focus()
  })
}

/** Builds the strips for a game's sections: each strip its own share of them, or all of them. */
export function initNav(sections: readonly Section[], strips: readonly [HTMLElement, (readonly Section[])?][]): void {
  all = sections
  for (const [strip, share] of strips) fill(strip, share?.filter(section => sections.includes(section)) ?? sections)
  // Panels of sections this game lacks never show.
  for (const id of Object.keys(SECTIONS)) $('#' + id).hidden = true
  document.addEventListener('keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
    const section = all[Number(event.key) - 1]
    if (!section) return
    event.preventDefault()
    select(section, true)
  })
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
      select(section)
    },
    true
  )
  select(sections[0] ?? 'general')
}
