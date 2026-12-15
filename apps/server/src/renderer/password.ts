import { MIN_PASSWORD } from '../shared/admin.ts'
import { element, svgElement } from './dom.ts'

export function passwordField(id: string, title: string, fresh = false) {
  const label = element('label', title)
  label.htmlFor = id
  const input = element('input', undefined, 'field')
  input.type = 'password'
  input.id = id
  input.required = true
  input.maxLength = 256
  input.autocomplete = fresh ? 'new-password' : 'current-password'
  if (fresh) input.minLength = MIN_PASSWORD
  const row = element('div', undefined, 'password-row')
  const toggle = element('button', undefined, 'btn')
  toggle.type = 'button'
  const eye = svgElement('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' })
  eye.append(svgElement('path', { d: 'M2 12Q12 -4 22 12Q12 28 2 12Z' }), svgElement('circle', { cx: 12, cy: 12, r: 3 }))
  toggle.append(eye)
  function show(visible: boolean) {
    input.type = visible ? 'text' : 'password'
    toggle.title = (visible ? 'Hide ' : 'Show ') + title.toLowerCase()
    toggle.setAttribute('aria-label', toggle.title)
    toggle.setAttribute('aria-pressed', String(visible))
  }
  toggle.onclick = () => show(input.type === 'password')
  row.append(input, toggle)
  const field = element('div', undefined, 'password-field')
  field.append(label, row)
  show(false)
  return {
    input,
    field,
    clear() {
      input.value = ''
      show(false)
    }
  }
}
