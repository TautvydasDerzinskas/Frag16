// The game modes as pictures to pick from: radio buttons, under their game's name once there is more than one game.
import { GAMES, type ModeInfo } from '../shared/games.ts'
import { type GameMode, isGameMode } from '../shared/modes.ts'
import { $$, element, icon } from './dom.ts'
import { tile } from './wall.ts'

export type ModeTiles = {
  value(): GameMode
  set(mode: GameMode): void
  disable(disabled: boolean): void
}

let count = 0

function option(name: string, { id, name: title, text }: ModeInfo): HTMLLabelElement {
  const input = element('input')
  Object.assign(input, { type: 'radio', name, value: id })
  const words = element('span', undefined, 'words')
  words.append(element('b', title), element('small', text))
  const tick = element('i', undefined, 'tick')
  tick.append(icon('i-check'))
  const label = element('label', undefined, 'mode-tile')
  tile(label, id)
  label.append(input, tick, words)
  return label
}

/** Fills `root` with a tile for every mode. `change` hears of the host's picks, not of `set`. */
export function modeTiles(root: HTMLElement, change: (mode: GameMode) => void): ModeTiles {
  const name = `mode-${++count}`
  const games = Object.values(GAMES)
  root.replaceChildren(
    ...games.map(game => {
      const group = element('fieldset')
      const legend = element('legend', game.name)
      if (games.length === 1) legend.className = 'sr-only'
      const tiles = element('div', undefined, 'tiles')
      tiles.append(...game.modes.map(info => option(name, info)))
      group.append(legend, tiles)
      return group
    })
  )
  const inputs = $$<HTMLInputElement>('input', root)
  const value = (): GameMode => {
    const picked = inputs.find(input => input.checked)?.value
    return isGameMode(picked) ? picked : 'classic'
  }
  for (const input of inputs) input.addEventListener('change', () => change(value()))
  return {
    value,
    set(mode) {
      for (const input of inputs) input.checked = input.value === mode
    },
    disable(disabled) {
      for (const input of inputs) input.disabled = disabled
    }
  }
}
