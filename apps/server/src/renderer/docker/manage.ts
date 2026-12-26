// The Docker page's Manage window: every section of the server on the stage. The stage shows three of them live beside
// the server's name. There is one copy of the sections (#sections), and it moves to where it's being used.
import { modeOf } from '../../shared/modes.ts'
import type { Section } from '../../shared/games.ts'
import { $ } from '../dom.ts'
import { currentSection, onSelect, select } from '../nav.ts'
import type { AppData } from '../store.ts'
import { tile } from '../wall.ts'
import { closable, openWindow } from '../windows.ts'

/** The sections the stage shows. */
export const LIVE: readonly Section[] = ['roster', 'terminal', 'rotation']

const dialog = () => $<HTMLDialogElement>('#manageWindow')
/** The section the stage goes back to as the window closes. */
let live: Section = 'roster'

function open(section: Section): void {
  $('#manageSlot').append($('#sections'))
  openWindow(dialog())
  if (currentSection() !== section) select(section, true)
}

export function close(): void {
  if (dialog().open) dialog().close()
}

export function init(): void {
  closable(dialog())
  $('#manage').hidden = false
  $('#manage').addEventListener('click', () => open('general'))
  dialog().addEventListener('close', () => {
    $('#slot').append($('#sections'))
    select(live)
  })
  onSelect(section => {
    if (dialog().open) return
    if (LIVE.includes(section)) live = section
    // Asked for from elsewhere, such as by a shortcut: the stage has no room for it, so the window opens.
    else open(section)
  })
}

export function render({ settings, state }: AppData): void {
  tile($('#managePic'), modeOf(settings))
  $('#manageName').textContent = state.name || settings.name
  const lamp = $('#manageStatus')
  lamp.textContent = state.status
  lamp.dataset.status = state.status
}
