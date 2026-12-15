// The Docker page's list of servers (design/multi-server.html, option A), served at / (src/web/http.ts): loads the
// list, wires each part to the store and listens to the container's news. Each server's own page is index.html under
// servers/<id>/.
import { errorMessage } from '../dom.ts'
import { LEFT_TOAST_MS, tabStorage, takeLeftNote } from '../left-note.ts'
import { notify } from '../notify.ts'
import * as updates from '../panels/updates.ts'
import { initLock } from './admin.ts'
import { fleetApi, hasPlayPage, listen } from './api.ts'
import * as dialog from './dialog.ts'
import * as dock from './dock.ts'
import * as store from './store.ts'
import * as table from './table.ts'

async function start(): Promise<void> {
  // Back from a match that ended on its own: why it ended.
  const left = takeLeftNote(tabStorage())
  if (left) notify(left, LEFT_TOAST_MS)
  const fleet = await fleetApi.servers()
  store.start(fleet)
  table.init({ edit: dialog.openEdit, duplicate: dialog.openAdd, remove: dialog.confirmDelete })
  dialog.init()
  initLock()
  dock.init(() => dialog.openAdd())
  updates.init({
    updates: () => store.current().fleet.updates,
    check: fleetApi.checkUpdates,
    seen: fleetApi.seenUpdates,
    set: store.setUpdates
  })
  for (const part of [table.render, dock.render, dialog.render]) store.subscribe(part)
  store.subscribe(({ fleet }) => updates.render(fleet))
  store.setFleet(fleet)
  listen({ servers: store.setServers, refresh: store.setFleet, progress: store.setProgress })
  const first = fleet.servers[0]
  if (first) store.setPlay(await hasPlayPage(first.id))
}

start().catch(error => notify(errorMessage(error)))
