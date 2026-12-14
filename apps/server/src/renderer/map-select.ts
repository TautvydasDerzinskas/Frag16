// The map selectors (the Server tab's, Settings' and each rotation row's). They list the maps the server's game mode
// offers, which change with the mode, so each refills when the list does.
import { mapGroups } from '../shared/maps.ts'
import { element } from './dom.ts'

/**
 * Lists `maps` in `select`, in groups, unless it lists them already, and keeps its choice if it's still listed.
 * Says whether the options changed.
 */
export function fillMaps(select: HTMLSelectElement, maps: readonly string[]): boolean {
  const key = maps.join(' ')
  if (select.dataset.maps === key) return false
  const chosen = select.value
  select.replaceChildren(
    ...mapGroups(maps).map(({ label, maps: listed }) => {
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
