// How the pages look, chosen by each host for their own window or browser: the theme, and how see-through the glass is.
// Built as its own small script the pages run before the first paint (scripts/build.ts), so nothing flashes.
export const THEMES = ['dynamic', 'dark', 'light'] as const
export type Theme = (typeof THEMES)[number]
export const GLASS = ['clear', 'frosted', 'solid'] as const
export type Glass = (typeof GLASS)[number]
export type Look = { theme: Theme; glass: Glass }

export const LOOK_KEY = 'frag16.look'
export const DEFAULT_LOOK: Look = { theme: 'dynamic', glass: 'frosted' }

/** The stored choice, with the default for anything missing or unknown. */
export function parseLook(raw: string | null | undefined): Look {
  let value: Partial<Record<keyof Look, unknown>> = {}
  try {
    const data: unknown = JSON.parse(raw ?? '{}')
    if (data && typeof data === 'object') value = data
  } catch {
    // Not ours, or cut short: the defaults.
  }
  return {
    theme: THEMES.find(theme => theme === value.theme) ?? DEFAULT_LOOK.theme,
    glass: GLASS.find(glass => glass === value.glass) ?? DEFAULT_LOOK.glass
  }
}

/** The page's own storage, or undefined where the browser refuses it (some private windows throw on access). */
function storage(): Storage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

export const currentLook = (): Look => parseLook(storage()?.getItem(LOOK_KEY))

export function applyLook({ theme, glass }: Look, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = theme
  root.dataset.glass = glass
}

/** Applies a choice and keeps it. Without storage it lasts until the page closes. */
export function saveLook(look: Look): void {
  applyLook(look)
  try {
    storage()?.setItem(LOOK_KEY, JSON.stringify(look))
  } catch {
    // Full or refused: the choice still shows.
  }
}
