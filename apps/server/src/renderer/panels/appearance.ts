// The Appearance page of the app's or container's settings: the theme and the glass, applied and kept at once.
import { choice, setChoice } from '../controls.ts'
import { $ } from '../dom.ts'
import { currentLook, type Glass, type Look, saveLook, type Theme } from '../look.ts'

export function init(): void {
  let look = currentLook()
  const change = (patch: Partial<Look>) => {
    look = { ...look, ...patch }
    saveLook(look)
    draw()
  }
  const theme = choice<Theme>(
    'Theme',
    [
      ['dynamic', 'Dynamic'],
      ['dark', 'Dark'],
      ['light', 'Light']
    ],
    value => change({ theme: value })
  )
  const glass = choice<Glass>(
    'Transparency',
    [
      ['clear', 'Clear'],
      ['frosted', 'Frosted'],
      ['solid', 'Solid']
    ],
    value => change({ glass: value })
  )
  const draw = () => {
    setChoice(theme, look.theme, false)
    setChoice(glass, look.glass, false)
  }
  $('#themeChoice').replaceWith(theme)
  $('#glassChoice').replaceWith(glass)
  draw()
}
