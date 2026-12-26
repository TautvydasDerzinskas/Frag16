// The map selectors (the Server tab's, Settings' and each rotation row's). They list the maps the server's game mode
// offers, which change with the mode, so each refills when the list does.
import { mapGroups } from '../games/cs16/maps.ts'
import type { GameMode } from '../shared/modes.ts'
import { element } from './dom.ts'

/**
 * Lists `maps` (those a server running `mode` offers) in `select`, in groups, unless it lists them so already, and
 * keeps its choice if it's still listed. Says whether the options changed.
 */
export function fillMaps(select: HTMLSelectElement, maps: readonly string[], mode: GameMode): boolean {
  const groups = mapGroups(maps, mode)
  const key = groups.map(({ label, maps: listed }) => `${label}: ${listed.join(' ')}`).join('\n')
  if (select.dataset.maps === key) return false
  const chosen = select.value
  select.replaceChildren(
    ...groups.map(({ label, maps: listed }) => {
      const group = element('optgroup')
      group.label = label
      group.append(...listed.map(map => new Option(map, map)))
      return group
    })
  )
  select.dataset.maps = key
  if (maps.includes(chosen)) select.value = chosen
  return true
}
