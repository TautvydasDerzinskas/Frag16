import path from 'node:path'
import { app, Menu, type MenuItemConstructorOptions, nativeImage, Tray } from 'electron'
import type { ServerState, Settings } from '../shared/types.ts'

export type TrayActions = { show(): void; start(): void; stop(): void; copy(): void }
type TrayView = { state: ServerState; settings: Settings; installed: boolean; installing: boolean }

const mac = process.platform === 'darwin'
let tray: Tray | undefined
let menu: Menu | undefined
let previous: string | undefined

/** The open tray menu, for tests and for knowing whether the app can hide to the tray. */
export const current = (): Menu | undefined => menu

export function create(show: () => void): void {
  const icon = nativeImage.createFromPath(path.join(__dirname, mac ? 'trayTemplate.png' : 'tray.png'))
  if (icon.isEmpty()) throw Error('Could not load the tray icon.')
  if (mac) icon.setTemplateImage(true)
  tray = new Tray(icon)
  if (!mac) tray.on('click', show)
}

// Avoid rebuilding an open native menu on every poll or roster update.
export function refresh({ state, settings, installed, installing }: TrayView, actions: TrayActions): void {
  if (!tray) return
  const online = state.status === 'Online'
  const running = !['Offline', 'Failed'].includes(state.status)
  const ready = installed && !!settings.folder
  const name = state.name || settings.name
  const summary = online
    ? `Online · ${state.map} · ${state.players}/${state.slots} players`
    : installing
      ? 'Installing engine…'
      : state.status
  const key = JSON.stringify([name, summary, ready])
  if (previous === key) return
  previous = key

  const items: MenuItemConstructorOptions[] = [
    { label: name, enabled: false },
    { label: summary, enabled: false },
    { type: 'separator' },
    { label: 'Show Frag16 Server', id: 'show', click: actions.show }
  ]
  if (running) {
    items.push({ label: 'Copy server address', id: 'copy', click: actions.copy })
    if (state.status !== 'Starting' && state.status !== 'Stopping')
      items.push({ label: 'Stop server', id: 'stop', click: actions.stop })
  } else if (ready && !installing) {
    items.push({ label: 'Start server', id: 'start', click: actions.start })
  }
  items.push({ type: 'separator' }, { label: 'Quit Frag16 Server', id: 'quit', click: () => app.quit() })
  menu = Menu.buildFromTemplate(items)
  tray.setToolTip(`Frag16 Server · ${name}\n${summary}`)
  tray.setContextMenu(menu)
}

export function destroy(): void {
  tray?.destroy()
  tray = menu = previous = undefined
}
