// Renderer entry: loads the snapshot, wires each panel to the store, and keeps the clocks running.
import { $, errorMessage } from './dom.ts'
import { LEFT_TOAST_MS, tabStorage, takeLeftNote } from './left-note.ts'
import { notify } from './notify.ts'
import * as admins from './panels/admins.ts'
import * as terminal from './panels/console.ts'
import * as dock from './panels/dock.ts'
import * as players from './panels/players.ts'
import * as plugins from './panels/plugins.ts'
import * as rotation from './panels/rotation.ts'
import * as server from './panels/server.ts'
import * as settings from './panels/settings.ts'
import * as setup from './panels/setup.ts'
import * as statusbar from './panels/statusbar.ts'
import * as updates from './panels/updates.ts'
import * as store from './store.ts'
import { initTabs } from './tabs.ts'
import { pageTitle } from './view.ts'

const api = window.frag16

function keepTime(): void {
  let clock: ReturnType<typeof setInterval> | undefined
  const update = () => {
    clearInterval(clock)
    if (document.hidden) return
    server.tick()
    clock = setInterval(() => server.tick(), 1000)
  }
  document.addEventListener('visibilitychange', update)
  update()
}

async function start(): Promise<void> {
  // Back from a match that ended on its own: why it ended.
  const left = takeLeftNote(tabStorage())
  if (left) notify(left, LEFT_TOAST_MS)
  document.documentElement.classList.toggle('mac', api.mac)
  document.documentElement.classList.toggle('web', api.web)
  // In a container every server's page sits under the list of them all, and its tab goes by the server's name.
  $('#allServers').hidden = !api.web
  initTabs()
  const snapshot = await api.snapshot()
  store.apply(snapshot)
  const data = store.current()
  for (const panel of [dock, server, rotation, plugins, settings, setup]) panel.init(data)
  players.init()
  admins.init()
  updates.init({
    updates: () => store.current().updates,
    check: () => api.checkUpdates(),
    seen: () => api.seenUpdates(),
    set: store.setUpdates
  })
  terminal.init(snapshot.logs)
  for (const panel of [dock, server, players, rotation, plugins, settings, admins, terminal, statusbar, updates, setup])
    store.subscribe(panel.render)
  store.subscribe(({ state }) => {
    if (state.error) notify(state.error)
  })
  if (api.web)
    store.subscribe(({ settings }) => {
      document.title = pageTitle(settings.name)
    })
  store.apply(snapshot)
  api.onLog(terminal.append)
  api.onState(store.setState)
  api.onProgress(store.setProgress)
  api.onRefresh(next => {
    store.apply(next)
    terminal.reset(next.logs)
  })
  keepTime()
}

start().catch(error => notify(errorMessage(error)))
