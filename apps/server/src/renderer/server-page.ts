// What the desktop app and the Docker page share: the parts that show one server, started and kept in step with the
// store. Each page adds its own windows around them.
import * as changeMode from './change-mode.ts'
import { GAMES, type Section } from '../shared/games.ts'
import type { Snapshot } from '../shared/types.ts'
import { LEFT_TOAST_MS, tabStorage, takeLeftNote } from './left-note.ts'
import { initNav } from './nav.ts'
import { notify } from './notify.ts'
import * as admins from './panels/admins.ts'
import * as appearance from './panels/appearance.ts'
import * as terminal from './panels/console.ts'
import * as hero from './panels/hero.ts'
import * as players from './panels/players.ts'
import * as plugins from './panels/plugins.ts'
import * as rotation from './panels/rotation.ts'
import * as settings from './panels/settings.ts'
import * as setup from './panels/setup.ts'
import * as store from './store.ts'

/** The failure the host has been told of: its line stays under the server's name, and the toast says it once. */
let told: string | undefined

/** Starts every part with the first snapshot. `strips` are the page's lists of sections (nav.ts). */
export function startServer(snapshot: Snapshot, strips: readonly [HTMLElement, (readonly Section[])?][]): void {
  const api = window.frag16
  // Back from a match that ended on its own: why it ended.
  const left = takeLeftNote(tabStorage())
  if (left) notify(left, LEFT_TOAST_MS)
  document.documentElement.classList.toggle('mac', api.mac)
  store.apply(snapshot)
  const data = store.current()
  initNav(GAMES[data.settings.game].sections, strips)
  hero.init(setup.open)
  rotation.init(data)
  plugins.init(data)
  settings.init()
  players.init()
  admins.init()
  terminal.init(snapshot.logs)
  changeMode.init()
  appearance.init()
  for (const panel of [hero, players, rotation, plugins, settings, admins, terminal, changeMode, setup])
    store.subscribe(panel.render)
  told = snapshot.state.error
  store.subscribe(({ state: { error } }) => {
    if (error && error !== told) notify(error)
    told = error
  })
  store.apply(snapshot)
  setup.init(data)
  api.onLog(terminal.append)
  api.onState(store.setState)
  api.onProgress(store.setProgress)
  api.onRefresh(next => {
    store.apply(next)
    terminal.reset(next.logs)
  })
  keepTime()
}

/** Shows another server's snapshot in place of this one's, with nothing left of what was being edited. */
export function replaceServer(snapshot: Snapshot): void {
  for (const panel of [rotation, plugins, settings, admins]) panel.reset()
  told = snapshot.state.error
  store.apply(snapshot)
  terminal.reset(snapshot.logs)
  void hero.findPlayPage()
}

function keepTime(): void {
  let clock: ReturnType<typeof setInterval> | undefined
  const update = () => {
    clearInterval(clock)
    if (document.hidden) return
    hero.tick()
    clock = setInterval(() => hero.tick(), 1000)
  }
  document.addEventListener('visibilitychange', update)
  update()
}
