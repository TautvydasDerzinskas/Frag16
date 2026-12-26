import * as z from 'zod/mini'
import { challengeSchema, type AdminRequest } from '../shared/admin.ts'
import { $, element, errorMessage, svgElement } from './dom.ts'
import { notify } from './notify.ts'
import { pageRoot } from './page-root.ts'

const reply = z.object({
  error: z.optional(z.string()),
  enabled: z.optional(z.boolean()),
  challenge: z.optional(challengeSchema)
})
export class Cooldown extends Error {}
let changing = false

/** The control page and the login form post at the container root, even behind a proxy prefix. */
export async function admin(request: AdminRequest) {
  const change = ['setup', 'remove', 'change', 'logout'].includes(request.action)
  if (change) changing = true
  try {
    const response = await fetch(pageRoot() + 'admin-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request)
    })
    if (response.status === 401 || response.status === 409) location.reload()
    const result = reply.parse(await response.json())
    if (response.status === 429) throw new Cooldown(result.error)
    if (!response.ok) throw Error(result.error ?? 'Request failed.')
    return result
  } finally {
    if (change) changing = false
  }
}

export async function logout() {
  try {
    await admin({ action: 'logout' })
    location.reload()
  } catch (error) {
    notify(errorMessage(error))
  }
}

// The server closes streams on expiry and changes to credentials. EventSource reconnects with the new
// cookie when it's this browser that just set a password. Other tabs must recheck their session too.
let button: HTMLButtonElement | undefined

/** The Sign out button in the header, made with the first connection. */
function signOut(): HTMLButtonElement {
  const button = element('button', undefined, 'round admin-logout')
  button.type = 'button'
  button.title = 'Sign out'
  button.setAttribute('aria-label', 'Sign out')
  const svg = svgElement('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' })
  svg.append(svgElement('path', { d: 'M10 4H4v16h6M9 12h13m-5-5 5 5-5 5' }))
  button.append(svg)
  button.hidden = true
  button.onclick = () => void logout()
  $('#bell').before(button)
  // A page brought back from the browser's cache may outlive its session.
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload()
  })
  return button
}

export function watchAccess(events: EventSource) {
  const shown = (button ??= signOut())
  async function check() {
    try {
      const { enabled } = await admin({ action: 'status' })
      shown.hidden = !enabled
      document.dispatchEvent(new CustomEvent('admin-lock', { detail: enabled }))
    } catch (error) {
      notify(errorMessage(error))
    }
  }
  events.addEventListener('open', () => void check())
  events.addEventListener('access', () => {
    if (!changing) location.reload()
  })
  events.addEventListener('error', () => {
    if (events.readyState === EventSource.CLOSED && !changing) void check()
  })
}
