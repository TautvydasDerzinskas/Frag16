// The Admins section (design/admin-menu.html, option E): the saved admins, invite codes waiting to be used, and bans.
// Its changes apply at once, apart from the settings form: while the server runs they go through the admin plugin.
import type { AdminAction, AdminResult, AdminView, Role } from '../../shared/types.ts'
import { setSwitch, toggleSwitch } from '../controls.ts'
import { adminCount, roleNames, timeLeft, viaText } from '../admins-view.ts'
import { $, copyText, element, errorMessage, on } from '../dom.ts'
import { plural } from '../format.ts'
import { notify } from '../notify.ts'
import { type AppData, apply, current } from '../store.ts'
import { currentSection, onSelect } from '../nav.ts'
import { busyReason } from '../view.ts'

const api = () => window.frag16
const roles: readonly Role[] = ['moderator', 'admin', 'owner']
let list: AdminView = { admins: [], invites: [], bans: [] }
/** When the plugin last changed its file, as the server last said: a new value means the list is out of date. */
let stamp: number | undefined
let loading = false
let localSwitch: HTMLButtonElement | undefined
let savingLocal = false
/** Why changes wait, while the server is between states: it refuses them then. */
let blocked: string | undefined

const visible = () => currentSection() === 'admins'

/** Disables a button that changes the admins or bans while `blocked`, with the reason as its tooltip. */
function block(button: HTMLButtonElement, unavailable = false): void {
  button.disabled = unavailable || !!blocked
  button.title = blocked ?? ''
}

function roleOptions(select: HTMLSelectElement, chosen: Role): void {
  select.replaceChildren(...roles.map(role => new Option(roleNames[role], role, false, role === chosen)))
}

function entry(
  main: (string | HTMLElement)[],
  detail: string,
  button: string,
  label: string,
  action: AdminAction,
  done: string
): HTMLLIElement {
  const item = element('li')
  const name = element('span', undefined, 'name')
  name.append(...main)
  const remove = element('button', button, 'btn sm')
  remove.type = 'button'
  remove.setAttribute('aria-label', label)
  block(remove)
  remove.addEventListener('click', () => void run(action, done))
  item.append(name, element('span', detail, 'detail'), remove)
  return item
}

const badge = (role: Role) => element('span', roleNames[role], `badge role-${role}`)
const none = (text: string) => element('li', text, 'none')

function draw(): void {
  const now = Date.now()
  const { admins, invites, bans } = list
  $('#adminCount').textContent = adminCount(admins.length, invites.length)
  $('#adminList').replaceChildren(
    ...admins.map(admin =>
      entry(
        [badge(admin.role), element('span', admin.name)],
        `${viaText(admin.via)} · added by ${admin.by || 'Frag16 Server'}`,
        'Remove',
        `Remove ${admin.name} from the admins`,
        { kind: 'remove', id: admin.id },
        `${admin.name} is no longer an admin.`
      )
    ),
    ...invites.map(invite =>
      entry(
        [badge(invite.role), element('span', 'Invite code', 'muted')],
        timeLeft(invite.until, now),
        'Cancel',
        `Cancel the ${roleNames[invite.role].toLowerCase()} invite code`,
        { kind: 'remove', id: invite.id },
        'Invite code cancelled.'
      )
    ),
    ...(admins.length || invites.length ? [] : [none('No admins. Make an invite code for a player you trust.')])
  )
  $('#banCount').textContent = bans.length ? plural(bans.length, 'ban', 'bans') : ''
  $('#banList').replaceChildren(
    ...bans.map(ban =>
      entry(
        [element('span', ban.name)],
        `${timeLeft(ban.until, now)} · by ${ban.by || 'Frag16 Server'}`,
        'Unban',
        `Unban ${ban.name}`,
        { kind: 'remove', id: ban.id },
        `${ban.name} can join again.`
      )
    ),
    ...(bans.length ? [] : [none('No one is banned. Admins ban from the game, you from Players.')])
  )
}

async function load(): Promise<void> {
  if (loading) return
  loading = true
  try {
    list = await api().admins()
    draw()
  } catch (error) {
    notify(errorMessage(error))
  } finally {
    loading = false
  }
}

/** Takes an action and shows the list after it; the result, or nothing when it failed (with a toast saying why). */
async function run(action: AdminAction, done: string): Promise<AdminResult | undefined> {
  try {
    const result = await api().adminAction(action)
    list = { admins: result.admins, invites: result.invites, bans: result.bans }
    draw()
    notify(done)
    return result
  } catch (error) {
    notify(errorMessage(error))
    return undefined
  }
}

/** Turns "players on this computer are admins" on or off; it applies at once, also to a running server. */
async function setLocalAdmin(on: boolean): Promise<void> {
  if (savingLocal || !localSwitch) return
  savingLocal = true
  setSwitch(localSwitch, on, true)
  try {
    apply(await api().localAdmin(on))
  } catch (error) {
    notify(errorMessage(error))
  } finally {
    savingLocal = false
    // The switch was disabled while it saved, which dropped its focus.
    render(current())
    if (document.activeElement === document.body) localSwitch.focus()
  }
}

export function init(): void {
  localSwitch = toggleSwitch('Players on this computer are admins', on => void setLocalAdmin(on))
  localSwitch.setAttribute('aria-describedby', 'localAdminHint')
  $('#localAdminSwitch').replaceChildren(localSwitch)
  roleOptions($<HTMLSelectElement>('#inviteRole'), 'admin')
  roleOptions($<HTMLSelectElement>('#passwordRole'), 'moderator')
  on(
    '#invite',
    'click',
    async () => {
      const role = $<HTMLSelectElement>('#inviteRole').value as Role
      const code = (
        await run({ kind: 'invite', role }, `Invite code for ${role === 'moderator' ? 'a' : 'an'} ${role} made.`)
      )?.code
      if (!code) return
      $('#inviteCode').textContent = code
      $('#inviteSay').textContent = '/admin ' + code
      $('#codeBox').hidden = false
    },
    notify
  )
  on(
    '#copyCode',
    'click',
    async () => {
      await copyText($('#inviteCode').textContent ?? '')
      notify('Invite code copied.')
    },
    notify
  )
  on(
    '#showPassword',
    'click',
    () => {
      const form = $('#passwordForm')
      form.hidden = !form.hidden
      $('#showPassword').setAttribute('aria-expanded', String(!form.hidden))
      if (!form.hidden) $<HTMLInputElement>('#adminName').focus()
    },
    notify
  )
  $('#adminPassword').addEventListener('input', () => {
    $('#passwordSay').textContent = $<HTMLInputElement>('#adminPassword').value || 'password'
  })
  on(
    '#adminForm',
    'submit',
    async () => {
      const name = $<HTMLInputElement>('#adminName')
      const password = $<HTMLInputElement>('#adminPassword')
      const role = $<HTMLSelectElement>('#passwordRole').value as Role
      if (
        !(await run(
          { kind: 'password', name: name.value, password: password.value, role },
          `${name.value.trim()} can sign in as ${role === 'moderator' ? 'a' : 'an'} ${role}.`
        ))
      )
        return
      name.value = ''
      password.value = ''
      $('#passwordSay').textContent = 'password'
    },
    notify
  )
  onSelect(section => {
    if (section === 'admins') void load()
  })
  // The time left on invites and bans counts down while it shows.
  setInterval(() => {
    if (visible() && !document.hidden) draw()
  }, 30_000)
}

/** Forgets this server's list and the code just made: the page shows another server now. */
export function reset(): void {
  list = { admins: [], invites: [], bans: [] }
  stamp = undefined
  loading = false
  $('#codeBox').hidden = true
  draw()
  if (visible()) void load()
}

export function render({ amxxAvailable, state, settings, updates }: AppData): void {
  // Docker can't tell who is on the server's own computer, so it has no such rule.
  $('#localAdminGroup').hidden = updates.install === 'docker'
  if (localSwitch && !savingLocal) setSwitch(localSwitch, settings.localAdmin, !amxxAvailable)
  $('#adminsBlocked').hidden = amxxAvailable
  $<HTMLButtonElement>('#showPassword').disabled = !amxxAvailable
  const reason = busyReason(state.status)
  const changed = reason !== blocked
  blocked = reason
  for (const button of ['#invite', 'button[form="adminForm"]']) block($<HTMLButtonElement>(button), !amxxAvailable)
  if (changed) draw()
  // While the server runs, the plugin may change the file itself: from the game, or after an action here.
  if (state.adminsChanged !== stamp) {
    stamp = state.adminsChanged
    if (visible()) void load()
  }
}
