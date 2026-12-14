// The toast in the bottom-right corner.
import { $ } from './dom.ts'

let timer: ReturnType<typeof setTimeout> | undefined

export function notify(message: string, ms = 3400): void {
  const toast = $('#toast')
  clearTimeout(timer)
  toast.textContent = message
  toast.hidden = false
  timer = setTimeout(() => {
    toast.hidden = true
  }, ms)
}
