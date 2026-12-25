// The toast at the bottom of the page: short confirmations and errors. It's a popover, so it shows over an open window.
import { $ } from './dom.ts'

let timer: ReturnType<typeof setTimeout> | undefined

/** Shows `message`. An empty one, from a call the page moved on from (web-api.ts), shows nothing. */
export function notify(message: string, ms = 3400): void {
  if (!message) return
  const toast = $('#toast')
  clearTimeout(timer)
  toast.textContent = message
  // Shown again, it goes above a window opened since.
  if (toast.matches(':popover-open')) toast.hidePopover()
  toast.showPopover()
  timer = setTimeout(() => toast.hidePopover(), ms)
}
