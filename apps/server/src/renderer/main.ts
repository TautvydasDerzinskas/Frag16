// The desktop app's window (design/server-glass.html, Dock): its one server, with the server's sections in the dock, and
// the app's own settings in a window.
import { $, errorMessage, on } from './dom.ts'
import { notify } from './notify.ts'
import * as files from './panels/files.ts'
import * as updates from './panels/updates.ts'
import { startServer } from './server-page.ts'
import * as store from './store.ts'
import { pagedWindow } from './windows.ts'

const api = window.frag16

async function start(): Promise<void> {
  const snapshot = await api.snapshot()
  startServer(snapshot, [[$('#dock')]])
  const app = pagedWindow('#appWindow')
  $('#openApp').addEventListener('click', () => app.open('appearance'))
  $('#heroMode').hidden = false
  // The hero has the button here; General has it on the Docker page, whose hero has Manage.
  const hide = $<HTMLButtonElement>('#hide')
  hide.hidden = !snapshot.hasTray
  hide.title = api.mac ? 'Hide to the menu bar' : 'Hide to the system tray'
  hide.setAttribute('aria-label', hide.title)
  on('#hide', 'click', () => api.hide(), notify)
  files.init()
  updates.init(
    {
      updates: () => store.current().updates,
      check: () => api.checkUpdates(),
      seen: () => api.seenUpdates(),
      set: store.setUpdates
    },
    app
  )
  for (const panel of [files, updates]) store.subscribe(panel.render)
  store.redraw()
}

start().catch(error => notify(errorMessage(error)))
