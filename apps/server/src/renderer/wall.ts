// The picture behind the page: the game mode's own, faded into the next as it changes. Its colours follow it
// (styles/_tokens.scss). A mode whose picture isn't painted yet shows its colours alone.
import type { GameMode } from '../shared/modes.ts'
import { modeInfo } from '../shared/games.ts'
import { $, $$ } from './dom.ts'

/** Where the page's files are: the folder of this script, wherever the page itself was opened. */
const files = new URL('.', (document.currentScript as HTMLScriptElement | null)?.src || location.href)

export const pictureUrl = (picture: string): string => new URL(`art/${picture}.webp`, files).href

let shown: GameMode | undefined

export function showWall(mode: GameMode): void {
  if (mode === shown) return
  shown = mode
  document.documentElement.dataset.mode = mode
  const images = $$<HTMLImageElement>('img', $('#wall'))
  const { picture } = modeInfo(mode)
  const next = images.find(image => !image.classList.contains('show')) ?? images[0]
  if (!picture || !next) {
    for (const image of images) image.classList.remove('show')
    return
  }
  // A picture that arrives after the host moved on stays hidden.
  next.onload = () => {
    if (shown !== mode) return
    for (const image of images) image.classList.toggle('show', image === next)
  }
  next.src = pictureUrl(picture)
}

/** Sets an element's background to a mode's picture, as its tile. */
export function tile(node: HTMLElement, mode: GameMode): void {
  const { picture } = modeInfo(mode)
  node.dataset.mode = mode
  node.style.backgroundImage = picture ? `url("${pictureUrl(picture)}")` : ''
}
