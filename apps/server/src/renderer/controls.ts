// The Settings tab's controls: switches, steppers and choice groups, and the row a setting sits in. Each is built
// once and then set from the draft settings on every render.
import { element } from './dom.ts'

function button(className: string, label?: string): HTMLButtonElement {
  const node = element('button', undefined, className)
  node.type = 'button'
  if (label) node.setAttribute('aria-label', label)
  return node
}

/** An on/off switch: a button with the switch role, which says whether it is on. */
export function toggleSwitch(label: string, change: (on: boolean) => void): HTMLButtonElement {
  const node = button('switch', label)
  node.setAttribute('role', 'switch')
  node.append(element('i'))
  node.addEventListener('click', () => change(node.getAttribute('aria-checked') !== 'true'))
  return node
}

export function setSwitch(node: HTMLButtonElement, on: boolean, disabled: boolean): void {
  node.setAttribute('aria-checked', String(on))
  node.disabled = disabled
}

export type Stepper = { root: HTMLElement; less: HTMLButtonElement; value: HTMLOutputElement; more: HTMLButtonElement }

const stepKeys: Record<string, 1 | -1> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }

/**
 * The step an arrow key asks a stepper for, or 0 when the key is an arrow but the button that way is disabled (the
 * value is at that end, or the setting is locked), or undefined for any other key.
 */
export function keyStep(key: string, less: { disabled: boolean }, more: { disabled: boolean }): 1 | -1 | 0 | undefined {
  const direction = stepKeys[key]
  if (!direction) return undefined
  return (direction > 0 ? more : less).disabled ? 0 : direction
}

/** − value +, for a setting that steps through set values. Arrow keys on either button step too. */
export function stepper(label: string, step: (direction: 1 | -1) => void): Stepper {
  const root = element('span', undefined, 'stepper')
  root.setAttribute('role', 'group')
  root.setAttribute('aria-label', label)
  const less = button('', 'Less')
  less.textContent = '−'
  const more = button('', 'More')
  more.textContent = '+'
  const value = element('output')
  value.setAttribute('aria-live', 'polite')
  less.addEventListener('click', () => step(-1))
  more.addEventListener('click', () => step(1))
  root.addEventListener('keydown', event => {
    const direction = keyStep(event.key, less, more)
    if (direction === undefined) return
    event.preventDefault()
    if (direction) step(direction)
  })
  root.append(less, value, more)
  return { root, less, value, more }
}

export function setStepper(
  { less, value, more }: Stepper,
  text: string,
  at: { min: boolean; max: boolean },
  disabled: boolean
): void {
  const focused = less.ownerDocument.activeElement
  value.textContent = text
  less.disabled = disabled || at.min
  more.disabled = disabled || at.max
  // A focused button that reaches its end is disabled, and the page would drop its focus, so arrow keys would stop
  // reaching the stepper. Focus moves to the other button instead.
  if (focused === less && less.disabled && !more.disabled) more.focus()
  else if (focused === more && more.disabled && !less.disabled) less.focus()
}

const moves: Record<string, 1 | -1> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** A group of choices, one of them picked: radio buttons drawn as a segmented control, moved through with arrows. */
export function choice<T extends string | number>(
  label: string,
  options: readonly (readonly [T, string])[],
  pick: (value: T) => void
): HTMLElement {
  const root = element('span', undefined, 'choice')
  root.setAttribute('role', 'radiogroup')
  root.setAttribute('aria-label', label)
  const buttons = options.map(([value, text]) => {
    const node = button('')
    node.textContent = text
    node.setAttribute('role', 'radio')
    node.dataset.value = String(value)
    node.addEventListener('click', () => pick(value))
    return node
  })
  root.addEventListener('keydown', event => {
    const index = buttons.findIndex(node => node === document.activeElement)
    const move = moves[event.key]
    if (index < 0 || !move) return
    event.preventDefault()
    const next = (index + move + buttons.length) % buttons.length
    const option = options[next]
    if (!option || buttons[next]?.disabled) return
    pick(option[0])
    buttons[next]?.focus()
  })
  root.append(...buttons)
  return root
}

export function setChoice(root: HTMLElement, value: string | number, disabled: boolean): void {
  for (const node of root.querySelectorAll<HTMLButtonElement>('[role="radio"]')) {
    const on = node.dataset.value === String(value)
    node.setAttribute('aria-checked', String(on))
    // One stop in the tab order: the picked choice.
    node.tabIndex = on ? 0 : -1
    node.disabled = disabled
  }
}

export type Row = { root: HTMLElement; when: HTMLElement; hint: HTMLElement }

/** A setting: its name, a tag saying when a change applies, a hint below, and its control on the right. */
export function settingRow(label: string, control: HTMLElement): Row {
  const root = element('div', undefined, 'setting')
  const name = element('span', undefined, 'name')
  const text = element('span', label)
  const when = element('span', undefined, 'when')
  const hint = element('small')
  hint.hidden = true
  name.append(text, when, hint)
  root.append(name, control)
  return { root, when, hint }
}

export function setRow({ root, when, hint }: Row, tag: string, note: string | undefined, locked = false): void {
  when.textContent = tag
  hint.textContent = note ?? ''
  hint.hidden = !note
  root.classList.toggle('locked', locked)
}
