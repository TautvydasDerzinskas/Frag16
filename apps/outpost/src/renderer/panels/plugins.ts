// The Plugins tab: AMX Mod X plugins, with game modes that exclude each other.
import type { Plugin } from '../../shared/types.ts'
import { $, $$, element, errorMessage, icon } from '../dom.ts'
import { notify } from '../notify.ts'
import { type AppData, apply, current } from '../store.ts'
import { select } from '../tabs.ts'
import { amxxStatus, isActive, pluginHint } from '../view.ts'

const api = () => window.outpost
let saving = false

function badge(text: string, className: string, title?: string): HTMLSpanElement {
  const node = element('span', text, 'badge ' + className)
  if (title) node.title = title
  return node
}

function row({ id, name, description, required, tier }: Plugin): HTMLLabelElement {
  const label = element('label', undefined, 'plugin-row')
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
  return label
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
    apply(await api().save({ ...current().settings, amxx: { enabled: true, plugins } }))
  } catch (error) {
    notify(errorMessage(error))
  } finally {
    saving = false
    render(current())
  }
}

export function init({ catalog }: AppData): void {
  $('#pluginOptions').replaceChildren(...catalog.map(row))
  $('#pluginOptions').addEventListener('change', change)
  $('#inspectPlugins').addEventListener('click', async () => {
    select('terminal')
    try {
      await api().command('amxx plugins')
    } catch (error) {
      notify(errorMessage(error))
    }
  })
}

export function render({ settings, amxxAvailable: available, state }: AppData): void {
  const { enabled, plugins } = settings.amxx
  const locked = isActive(state.status) || saving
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
    if (always) always.hidden = !available || missing
  }
  $('#pluginCount').textContent = available ? `${plugins.length} of ${inputs.length} on` : ''
  $('#inspectPlugins').hidden = !state.amxxLoaded
  $('#pluginHint').textContent = pluginHint({ available, state })
}
