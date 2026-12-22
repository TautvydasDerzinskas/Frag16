// The status bar under the frame.
import { $ } from '../dom.ts'
import { botsStatus } from '../settings-view.ts'
import type { AppData } from '../store.ts'
import { hint, portLabel } from '../view.ts'

export function render({ settings, amxxAvailable, state, installed, engineOutdated, botsInstalled }: AppData): void {
  $('#portInfo').textContent = portLabel(settings.port, settings, window.frag16.web)
  $('#amxxInfo').textContent = !amxxAvailable
    ? 'AMX Mod X unavailable'
    : settings.amxx.enabled
      ? `AMX Mod X · ${settings.amxx.plugins.length} plugins`
      : 'AMX Mod X off'
  $('#botsInfo').textContent = botsStatus(settings.bots, installed && botsInstalled, settings.slots)
  const text = hint(state, { installed, engineOutdated, folder: settings.folder })
  const box = $('#hint')
  box.textContent = text
  box.title = text
  box.dataset.status = state.status
}
