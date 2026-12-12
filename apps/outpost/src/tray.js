const { app, Menu, Tray, nativeImage } = require('electron')
const path = require('node:path')

const mac = process.platform === 'darwin'
let tray, menu, previous

function create(show) {
  const icon = nativeImage.createFromPath(path.join(__dirname, mac ? 'trayTemplate.png' : 'tray.png'))
  if (icon.isEmpty()) throw Error('Could not load the tray icon.')
  if (mac) icon.setTemplateImage(true)
  tray = new Tray(icon)
  if (!mac) tray.on('click', show)
}

// Avoid rebuilding an open native menu on every poll or roster update.
function refresh({ state, settings, installed, installing }, actions) {
  if (!tray) return
  const online = state.status === 'Online'
  const running = !['Offline', 'Failed'].includes(state.status)
  const ready = installed && !!settings.folder
  const name = state.name || settings.name
  const summary = online
    ? `Online · ${state.map} · ${state.players}/${state.slots} players`
    : installing ? 'Installing engine…' : state.status
  const key = JSON.stringify([name, summary, ready])
  if (previous === key) return
  previous = key

  const items = [
    { label: name, enabled: false },
    { label: summary, enabled: false },
    { type: 'separator' },
    { label: 'Show Outpost', id: 'show', click: actions.show }
  ]
  if (running) {
    items.push({ label: 'Copy server address', id: 'copy', click: actions.copy })
    if (state.status !== 'Stopping') items.push({ label: 'Stop server', id: 'stop', click: actions.stop })
  } else if (ready && !installing) {
    items.push({ label: 'Start server', id: 'start', click: actions.start })
  }
  items.push({ type: 'separator' }, { label: 'Quit Outpost', id: 'quit', click: () => app.quit() })
  menu = Menu.buildFromTemplate(items)
  tray.setToolTip(`Outpost · ${name}\n${summary}`)
  tray.setContextMenu(menu)
}

function destroy() {
  tray?.destroy()
  tray = menu = previous = undefined
}

module.exports = { create, refresh, destroy, get menu() { return menu } }
