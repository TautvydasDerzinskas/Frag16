// Small typed DOM helpers.

/** The element matching `selector`. Throws when it's missing, so a renamed id fails loudly. */
export function $<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const node = root.querySelector<T>(selector)
  if (!node) throw Error(`Missing element: ${selector}`)
  return node
}

export function $$<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] {
  return Array.from(root.querySelectorAll<T>(selector))
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string | number,
  className?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = String(text)
  if (className) node.className = className
  return node
}

const svgNs = 'http://www.w3.org/2000/svg'

/** An SVG element with these attributes. */
export function svgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
  text?: string
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(svgNs, tag)
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value))
  if (text !== undefined) node.textContent = text
  return node
}

/** An icon from the sprite in index.html. */
export function icon(id: string): SVGSVGElement {
  const svg = document.createElementNS(svgNs, 'svg')
  svg.setAttribute('aria-hidden', 'true')
  const use = document.createElementNS(svgNs, 'use')
  use.setAttribute('href', '#' + id)
  svg.append(use)
  return svg
}

export const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * Runs `action` for `type` events on the element matching `selector`, preventing the default
 * (form submits stay in the page) and passing any failure to `report`.
 */
export function on(
  selector: string,
  type: string,
  action: (event: Event) => unknown,
  report: (message: string) => void
): void {
  $(selector).addEventListener(type, async event => {
    event.preventDefault()
    try {
      await action(event)
    } catch (error) {
      report(errorMessage(error))
    }
  })
}

/** Copies text. The async clipboard needs HTTPS or localhost; on a plain-HTTP address the older copy command works. */
export async function copyText(text: string): Promise<void> {
  if (window.isSecureContext && navigator.clipboard) return navigator.clipboard.writeText(text)
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.append(area)
  area.select()
  const copied = document.execCommand('copy')
  area.remove()
  if (!copied) throw Error('The browser refused to copy.')
}
