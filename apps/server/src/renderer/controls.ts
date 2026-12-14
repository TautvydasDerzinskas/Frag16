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

/** A radio group of these buttons, one per value: a click picks its value, and arrow keys move the pick round. */
function radios<T>(
  root: HTMLElement,
  label: string,
  values: readonly T[],
  pick: (value: T) => void
): HTMLButtonElement[] {
  root.setAttribute('role', 'radiogroup')
  root.setAttribute('aria-label', label)
  const buttons = values.map(value => {
    const node = button('')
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
    const value = values[next]
    if (value === undefined || buttons[next]?.disabled) return
    pick(value)
    buttons[next]?.focus()
  })
  root.append(...buttons)
  return buttons
}

/** A group of choices, one of them picked: radio buttons drawn as a segmented control, moved through with arrows. */
export function choice<T extends string | number>(
  label: string,
  options: readonly (readonly [T, string])[],
  pick: (value: T) => void
): HTMLElement {
  const root = element('span', undefined, 'choice')
  const buttons = radios(
    root,
    label,
    options.map(([value]) => value),
    pick
  )
  buttons.forEach((node, index) => (node.textContent = options[index]?.[1] ?? ''))
  return root
}

/** A picture hidden from screen readers, and a caption that says what it shows. */
export type Picture = { image: SVGSVGElement; caption: string }

/** One choice drawn as a card: its name, a figure beside it, a sentence, and perhaps a picture with a caption. */
export type Card<T extends string> = {
  value: T
  name: string
  tag?: string
  text: string
  picture?: Picture | undefined
}

let cardCount = 0

/**
 * A group of choices drawn as cards side by side, one of them picked: radio buttons with room for a sentence and a
 * picture, moved through with arrows as a choice group is. A card's name labels it and the rest describes it.
 */
export function cards<T extends string>(
  label: string,
  options: readonly Card<T>[],
  pick: (value: T) => void
): HTMLElement {
  const root = element('div', undefined, 'cards')
  const buttons = radios(
    root,
    label,
    options.map(({ value }) => value),
    pick
  )
  buttons.forEach((node, index) => {
    const option = options[index]
    if (!option) return
    const id = `card-${++cardCount}`
    const name = element('span', option.name, 'name')
    name.id = id + '-name'
    const top = element('span', undefined, 'top')
    top.append(element('i', undefined, 'radio'), name)
    const described: string[] = []
    if (option.tag) {
      const tag = element('span', option.tag, 'tag')
      tag.id = id + '-tag'
      top.append(tag)
      described.push(tag.id)
    }
    const text = element('span', option.text, 'text')
    text.id = id + '-text'
    node.className = 'card'
    node.setAttribute('aria-labelledby', name.id)
    node.append(top, text)
    described.push(text.id)
    if (option.picture) {
      const caption = element('span', option.picture.caption, 'caption')
      caption.id = id + '-caption'
      node.append(option.picture.image, caption)
      described.push(caption.id)
    }
    node.setAttribute('aria-describedby', described.join(' '))
  })
  return root
}

/** Swaps the picture and caption of a card that has one for another. */
export function setPicture(root: HTMLElement, value: string, { image, caption }: Picture): void {
  const card = [...root.querySelectorAll<HTMLElement>('[role="radio"]')].find(node => node.dataset.value === value)
  const text = card?.querySelector(':scope > .caption')
  if (!text) return
  card?.querySelector(':scope > svg')?.replaceWith(image)
  text.textContent = caption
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
