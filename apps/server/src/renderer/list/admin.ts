// The container panel and password window (design/docker-admin-settings.html, option 2).
import { MIN_PASSWORD } from '../../shared/admin.ts'
import { admin, logout } from '../admin-api.ts'
import { $, errorMessage, element } from '../dom.ts'
import { notify } from '../notify.ts'
import { passwordField } from '../password.ts'

type Mode = 'setup' | 'manage' | 'change' | 'remove'

export function initLock() {
  const dialog = $<HTMLDialogElement>('#lockWindow')
  const form = $<HTMLFormElement>('#lockForm')
  const error = $('#lockError')
  const submit = $<HTMLButtonElement>('#lockSave')
  const code = $<HTMLInputElement>('#setupCode')
  const current = passwordField('lockCurrent', 'Current password')
  const next = passwordField('lockNext', 'New password', true)
  const repeat = passwordField('lockRepeat', 'Confirm new password', true)
  $('#currentField').append(current.field)
  $('#newFields').append(next.field, element('span', `Use at least ${MIN_PASSWORD} characters.`, 'hint'), repeat.field)
  let mode: Mode = 'setup'
  let enabled = false
  function state(active: boolean) {
    enabled = active
    $('#adminLock').hidden = false
    $('#lockState').textContent = enabled ? 'On' : 'Off'
    $('#lockHint').textContent = enabled
      ? 'Password and symbol check required.'
      : 'Anyone with the link can manage all servers.'
    $('#manageLock').textContent = enabled ? 'Manage lock' : 'Set password'
  }
  document.addEventListener('admin-lock', event => state((event as CustomEvent<boolean>).detail))
  function clear() {
    code.value = ''
    for (const field of [current, next, repeat]) field.clear()
    error.hidden = true
  }
  function show(page: Mode) {
    clear()
    mode = page
    const setup = mode === 'setup',
      manage = mode === 'manage',
      remove = mode === 'remove'
    $('#lockTitle').textContent = setup
      ? 'Set admin password'
      : manage
        ? 'Admin lock is on'
        : remove
          ? 'Turn off admin lock?'
          : 'Change password'
    const detail = $('#lockDetail')
    detail.textContent = setup
      ? 'Protect all servers in this container with one password and a two-symbol check.'
      : manage
        ? 'All server controls require sign-in. Direct play links stay public.'
        : remove
          ? 'Anyone who can reach the control page will be able to manage all servers. Make the page private first.'
          : 'Other browsers will be signed out. You’ll stay signed in here.'
    detail.className = remove ? 'note err' : ''
    $('#lockSetup').hidden = code.disabled = !setup
    $('#lockOptions').hidden = !manage
    $('#currentField').hidden = current.input.disabled = setup || manage
    $('#newFields').hidden = next.input.disabled = repeat.input.disabled = manage || remove
    $('#lockCancel').textContent = manage ? 'Done' : 'Cancel'
    submit.hidden = manage
    submit.className = remove ? 'btn danger' : 'btn primary'
    submit.textContent = remove ? 'Turn off lock' : setup ? 'Enable lock' : 'Save password'
    if (!dialog.open) dialog.showModal()
    ;(setup ? code : manage ? $('#changePassword') : current.input).focus()
  }

  $('#manageLock').onclick = () => show(enabled ? 'manage' : 'setup')
  $('#lockClose').onclick = () => dialog.close()
  $('#lockCancel').onclick = () => (mode === 'change' || mode === 'remove' ? show('manage') : dialog.close())
  $('#changePassword').onclick = () => show('change')
  $('#removeLock').onclick = () => show('remove')
  $('#lockLogout').onclick = () => void logout()
  dialog.onclose = clear
  form.onsubmit = async event => {
    event.preventDefault()
    if (submit.disabled || mode === 'manage') return
    const action = mode
    submit.disabled = true
    try {
      const password = current.input.value
      const value = next.input.value
      if (action !== 'remove') {
        if (value.trim().length < MIN_PASSWORD)
          throw Error(`Use at least ${MIN_PASSWORD} characters, excluding spaces at the ends.`)
        if (value !== repeat.input.value) throw Error('The new passwords don’t match.')
      }
      await admin(
        action === 'setup'
          ? { action, code: code.value.trim(), next: value }
          : action === 'change'
            ? { action, password, next: value }
            : { action, password }
      )
      state(action !== 'remove')
      dialog.close()
      notify(
        action === 'setup'
          ? 'Admin lock enabled. You’re signed in.'
          : action === 'change'
            ? 'Password changed. Other browsers signed out.'
            : 'Admin lock turned off.'
      )
    } catch (reason) {
      error.textContent = errorMessage(reason)
      error.hidden = false
    } finally {
      submit.disabled = false
    }
  }
}
