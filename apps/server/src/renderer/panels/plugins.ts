// The Plugins section: AMX Mod X plugins, with game modes that exclude each other. A plugin with settings has a cog, which
// opens its settings in the list's place: each setting's choices as cards (design/plugin-settings-view.html).
import { choiceClimbs, climbKey, pluginSettings, withOption } from '../../games/cs16/plugins.ts'
import type { PluginOptions } from '../../games/cs16/settings.ts'
import type { Plugin, PluginOption } from '../../shared/types.ts'
import { pictureOf, pictureSummary } from '../../shared/advert-picture.ts'
import { chart } from '../climb.ts'
import { cards, type Picture, setChoice, setPicture } from '../controls.ts'
import { $, $$, element, errorMessage, icon } from '../dom.ts'
import { notify } from '../notify.ts'
import { createPictureControl, type PictureControl } from '../picture-input.ts'
import { type AppData, apply, current } from '../store.ts'
import { select } from '../nav.ts'
import { amxxStatus, climbCaption, isActive, isBusy, pluginHint, settingsHint, settingsSummary } from '../view.ts'

const api = () => window.frag16
let saving = false
/** The plugin whose settings are open, or null while the list shows. */
let open: string | null = null

/**
 * A setting on its plugin's page: its name and when a change applies, then a card for each choice. `drawn` is the
 * climbs key its cards' charts show, or null when they have none.
 */
type Setting = {
  setting: PluginOption
  /** The setting's cards; a picture setting has its upload control instead. */
  choices: HTMLElement | null
  picture?: PictureControl
  lock: HTMLElement
  drawn: string | null
}

/** A plugin's settings view. */
type Page = { plugin: Plugin; root: HTMLElement; state: HTMLElement; settings: Setting[] }
const pages: Page[] = []
/** The list's cogs and the badges beside them that sum up each plugin's settings. */
const cogs = new Map<string, { cog: HTMLButtonElement; summary: HTMLElement }>()

function badge(text: string, className: string, title?: string): HTMLSpanElement {
  const node = element('span', text, 'badge ' + className)
  if (title) node.title = title
  return node
}

function row({ id, name, description, required, tier, options }: Plugin): HTMLDivElement {
  const root = element('div', undefined, 'plugin-row')
  const label = element('label', undefined, 'plugin-switch')
  const input = element('input')
  Object.assign(input, { type: 'checkbox', value: id, ariaLabel: name })
  input.setAttribute('role', 'switch')
  input.dataset.required = String(!!required)
  // Tier 1 plugins are whole game modes; only one runs on a server.
  input.dataset.mode = String(tier === 1)
  const title = element('span', name, 'title')
  if (tier === 1) title.append(badge('Game mode', 'mode', 'Only one game mode runs at a time'))
  if (required) {
    const always = badge('Always on', 'required')
    always.prepend(icon('i-lock'))
    title.append(always)
  }
  label.append(input, title, element('span', description, 'detail'))
  root.append(label)
  if (options?.length) {
    const summary = badge('', 'value')
    title.append(summary)
    const cog = element('button', undefined, 'btn sm cog')
    cog.type = 'button'
    cog.dataset.plugin = id
    cog.title = 'Settings'
    cog.append(icon('i-gear'))
    cog.addEventListener('click', () => show(id))
    root.append(cog)
    cogs.set(id, { cog, summary })
  }
  return root
}

/** Each choice's chart for a climbs key: every choice's climb, its own bright. None unless every choice has one. */
function pictures(setting: PluginOption, key: string): (Picture | undefined)[] {
  const climbs = choiceClimbs(setting, key)
  return setting.choices.map((_, index) => {
    const climb = climbs?.[index]
    return climbs && climb ? { image: chart(climbs, index), caption: climbCaption(climb) } : undefined
  })
}

/** A setting's cards, with the charts the plugin's default choices give until render() draws the host's. */
function settingView(plugin: Plugin, setting: PluginOption): Setting & { root: HTMLElement } {
  const root = element('div', undefined, 'option')
  const lock = element('span', 'Stop the server to change it', 'lock')
  lock.prepend(icon('i-lock'))
  const head = element('div', undefined, 'option-head')
  head.append(
    element('b', setting.name),
    element('span', 'at start', 'when'),
    lock,
    element('small', setting.description)
  )
  if (setting.kind === 'picture') {
    const picture = createPictureControl({
      preview: hash => api().advertPreview(hash),
      upload: image => api().advertPicture(image),
      choose: hash => savePicture(plugin.id, setting.id, hash)
    })
    root.append(head, picture.root)
    return { root, setting, choices: null, picture, lock, drawn: null }
  }
  const key = climbKey(plugin, setting, {})
  const drawn = pictures(setting, key)
  const choices = cards(
    setting.name,
    setting.choices.map(({ id, name, tag, description }, index) => ({
      value: id,
      name,
      tag,
      text: description,
      picture: drawn[index]
    })),
    value => void pick(plugin.id, setting.id, value, choices)
  )
  root.append(head, choices)
  return { root, setting, choices, lock, drawn: drawn.some(Boolean) ? key : null }
}

/** Redraws a setting's charts when the choices they follow have changed. */
function redraw(plugin: Plugin, entry: Setting, options: PluginOptions): void {
  const key = climbKey(plugin, entry.setting, options)
  const { choices } = entry
  if (!choices || entry.drawn === null || entry.drawn === key) return
  pictures(entry.setting, key).forEach((picture, index) => {
    const value = entry.setting.choices[index]?.id
    if (picture && value !== undefined) setPicture(choices, value, picture)
  })
  entry.drawn = key
}

function page(plugin: Plugin): Page {
  const root = element('section', undefined, 'group')
  root.dataset.plugin = plugin.id
  root.setAttribute('aria-labelledby', 'settings-' + plugin.id)
  const title = element('span', plugin.name)
  title.id = 'settings-' + plugin.id
  title.prepend(icon('i-gear'))
  const state = element('span', undefined, 'lbl')
  const header = element('div', undefined, 'hdr')
  header.append(title, state)
  const settings = (plugin.options ?? []).map(option => settingView(plugin, option))
  root.append(header, element('p', plugin.description, 'about'), ...settings.map(({ root }) => root))
  return { plugin, root, state, settings }
}

/** Opens a plugin's settings, or goes back to the list with null, and moves focus to where the host is now. */
function show(id: string | null): void {
  const from = open
  open = id
  render(current())
  if (id) $<HTMLButtonElement>('#pluginBack').focus()
  else if (from) cogs.get(from)?.cog.focus()
}

async function change(event: Event): Promise<void> {
  const changed = event.target
  if (!(changed instanceof HTMLInputElement)) return
  if (changed.checked && changed.dataset.mode === 'true') {
    for (const other of $$<HTMLInputElement>('#pluginOptions input[data-mode="true"]')) {
      if (other !== changed) other.checked = false
    }
  }
  const plugins = $$<HTMLInputElement>('#pluginOptions input:checked').map(input => input.value)
  saving = true
  try {
    for (const input of $$<HTMLInputElement>('#pluginOptions input')) input.disabled = true
    const { settings } = current()
    apply(await api().save({ ...settings, amxx: { ...settings.amxx, enabled: true, plugins } }))
  } catch (error) {
    notify(errorMessage(error))
  } finally {
    saving = false
    render(current())
  }
}

/** Saves a setting's new choice. The choice shows at once; one picked while a save runs is dropped. */
async function pick(plugin: string, setting: string, value: string, control: HTMLElement): Promise<void> {
  const { settings } = current()
  if (saving || settings.amxx.options[plugin]?.[setting] === value) return
  saving = true
  setChoice(control, value, false)
  try {
    const options = withOption(settings.amxx.options, plugin, setting, value)
    apply(await api().save({ ...settings, amxx: { ...settings.amxx, options } }))
  } catch (error) {
    notify(errorMessage(error))
  } finally {
    saving = false
    render(current())
  }
}

/** Saves the picture setting's new value, a picture's hash or '' for the placeholder. Rejects when it can't save. */
async function savePicture(plugin: string, setting: string, value: string): Promise<void> {
  const { settings } = current()
  if (saving) throw Error('Wait for the current save to finish.')
  if (settings.amxx.options[plugin]?.[setting] === value) return
  saving = true
  try {
    const options = withOption(settings.amxx.options, plugin, setting, value)
    apply(await api().save({ ...settings, amxx: { ...settings.amxx, options } }))
  } finally {
    saving = false
    render(current())
  }
}

export function init({ catalog }: AppData): void {
  $('#pluginOptions').replaceChildren(...catalog.map(row))
  $('#pluginOptions').addEventListener('change', change)
  pages.push(...catalog.filter(plugin => plugin.options?.length).map(page))
  $('#pluginConfig').append(...pages.map(({ root }) => root))
  $('#pluginBack').addEventListener('click', () => show(null))
  $('#pluginConfig').addEventListener('keydown', event => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    show(null)
  })
  $('#inspectPlugins').addEventListener('click', async () => {
    select('terminal')
    try {
      await api().command('amxx plugins')
    } catch (error) {
      notify(errorMessage(error))
    }
  })
}

/** Back to the list, for another server on the page. */
export function reset(): void {
  open = null
}

export function render({ settings, catalog, amxxAvailable: available, state, advertMaps }: AppData): void {
  const { enabled, plugins, options } = settings.amxx
  const running = isActive(state.status)
  const locked = running || saving
  const status = $('#amxxStatus')
  status.textContent = amxxStatus({ available, enabled, state })
  status.classList.toggle('loaded', !!state.amxxLoaded)
  const inputs = $$<HTMLInputElement>('#pluginOptions input')
  for (const input of inputs) {
    const missing = !!state.unconfirmed?.includes(input.value)
    input.checked = available && plugins.includes(input.value)
    input.disabled = input.dataset.required === 'true' || locked || !enabled || !available
    const label = input.closest('.plugin-row')
    label?.classList.toggle('unconfirmed', missing)
    const always = label?.querySelector<HTMLElement>('.required')
    if (always) {
      always.hidden = !available || missing
      if (input.value === 'nadedrop') {
        always.replaceChildren(icon('i-lock'), plugins.includes('frag16_csdm') ? 'Off in CSDM' : 'Always on')
      }
    }
  }
  for (const plugin of catalog) {
    const found = cogs.get(plugin.id)
    if (!found) continue
    const parts = [
      settingsSummary(pluginSettings(plugin, options)),
      ...(plugin.options?.some(setting => setting.kind === 'picture')
        ? [pictureSummary(pictureOf(options), advertMaps)]
        : [])
    ]
    const summary = parts.filter(Boolean).join(', ')
    found.summary.textContent = summary
    found.cog.ariaLabel = `${plugin.name} settings: ${summary}`
  }

  // Settings change while the server is stopped, as the switches do, whether or not their plugin is on.
  const fixed = running || !enabled || !available
  const shown = pages.find(({ plugin }) => plugin.id === open)
  $('#pluginList').hidden = !!shown
  $('#pluginConfig').hidden = !shown
  for (const { plugin, root, state: label, settings } of pages) {
    root.hidden = plugin !== shown?.plugin
    label.textContent = available && plugins.includes(plugin.id) ? 'On' : 'Off'
    const picks = pluginSettings(plugin, options)
    for (const entry of settings) {
      const { setting, choices, lock, picture } = entry
      if (picture) {
        picture.render(pictureOf(options), fixed || saving)
        lock.hidden = !running
        continue
      }
      redraw(plugin, entry, options)
      const picked = picks.find(({ setting: other }) => other === setting)?.choice
      // A save in progress keeps showing the choice it saves.
      if (choices && picked && !saving) setChoice(choices, picked.id, fixed)
      lock.hidden = !running
    }
  }

  $('#pluginCount').textContent = available ? `${plugins.length} of ${inputs.length} on` : ''
  $('#inspectPlugins').hidden = !state.amxxLoaded || !!shown
  $<HTMLButtonElement>('#inspectPlugins').disabled = isBusy(state.status)
  $('#pluginHint').textContent = shown
    ? settingsHint({ available, state, name: shown.plugin.name, on: available && plugins.includes(shown.plugin.id) })
    : pluginHint({ available, state })
}
