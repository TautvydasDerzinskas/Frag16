// The Console tab, and the latest lines mirrored on the Server tab.
import type { LogEntry } from '../../shared/types.ts'
import { $, element, on } from '../dom.ts'
import { logLabels, timeOfDay } from '../format.ts'
import { sendLine } from '../forms.ts'
import { notify } from '../notify.ts'
import type { AppData } from '../store.ts'
import { onSelect } from '../tabs.ts'
import { busyReason, isChanging } from '../view.ts'

const api = () => window.frag16
const limits = { logs: 500, recent: 40 }

function row(entry: LogEntry): HTMLDivElement {
  const line = element('div', undefined, entry.level)
  line.append(
    element('time', timeOfDay(entry.time)),
    element('em', logLabels[entry.level]),
    element('span', entry.message)
  )
  return line
}

function add(box: HTMLElement, entry: LogEntry, limit: number): void {
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 30
  box.append(row(entry))
  while (box.childElementCount > limit) box.firstElementChild?.remove()
  if (stick) box.scrollTop = box.scrollHeight
}

export function append(entry: LogEntry): void {
  add($('#logs'), entry, limits.logs)
  add($('#recent'), entry, limits.recent)
}

/** Replaces both views with `entries` (start-up and refreshes). */
export function reset(entries: LogEntry[]): void {
  for (const id of ['#logs', '#recent']) $(id).replaceChildren()
  entries.forEach(append)
  for (const id of ['#logs', '#recent']) $(id).scrollTop = $(id).scrollHeight
}

async function clear(): Promise<void> {
  await api().clear()
  reset([])
}

export function init(entries: LogEntry[]): void {
  reset(entries)
  on('#clear', 'click', clear, notify)
  on(
    '#copyLogs',
    'click',
    async () => {
      await api().copy('logs')
      notify('Logs copied')
    },
    notify
  )
  on(
    '#command',
    'submit',
    async () => {
      const input = $<HTMLInputElement>('#command input')
      const text = input.value.trim()
      if (!text) return
      if (text === 'clear') {
        input.value = ''
        await clear()
      } else {
        await sendLine(input, async line => {
          await api().command(line)
        })
      }
      $('#logs').scrollTop = $('#logs').scrollHeight
    },
    notify
  )
  onSelect(panel => {
    if (panel !== 'terminal') return
    $('#logs').scrollTop = $('#logs').scrollHeight
  })
}

/** Send, and Enter with it, waits while the server starts or stops. The field stays usable, to type ahead. */
export function render({ state }: AppData): void {
  const send = $<HTMLButtonElement>('#command button')
  send.disabled = isChanging(state.status)
  send.title = (send.disabled && busyReason(state.status)) || 'Send command'
}
