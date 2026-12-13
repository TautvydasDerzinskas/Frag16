// Electron main process. Bundled to dist/main.cjs; __dirname is dist/, next to ui/, preload.cjs and the tray icons.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, clipboard, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { Settings, Snapshot } from '../shared/types.ts'
import * as amxx from './amxx.ts'
import { defaults, lanAddress, maps, saveSettings, validate } from './config.ts'
import { checkData, checkMaps, plan, saveAndRefresh } from './launch.ts'
import { botsInstalled, install, installBots, installed } from './runtime.ts'
import { Server } from './server.ts'
import * as tray from './tray.ts'

const page = path.join(__dirname, 'ui', 'index.html')
const root = path.join(app.getPath('userData'), 'engine-v1')
const file = path.join(app.getPath('userData'), 'server.json')
const bundle = amxx.supported
  ? path.join(app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'build'), amxx.bundleName)
  : null
const server = new Server(next => plan(next, root, bundle))
let settings: Settings = defaults()
let win: BrowserWindow
let installation: Promise<void> | null = null
let controller: AbortController | undefined
let selectedFolder: string | undefined
let quitting = false
let shutdown: Promise<void> | undefined
let dockRetry: NodeJS.Timeout | undefined
let background = false
const mac = process.platform === 'darwin'
// On Linux the tray shows where the desktop hosts status icons (KDE, XFCE, Ubuntu's GNOME). Where none does, starting
// Outpost again brings the hidden window back (second-instance).
const hasTray = ['darwin', 'win32', 'linux'].includes(process.platform)

function address(): string {
  return ((settings.lan && lanAddress()) || '127.0.0.1') + ':' + settings.port
}

function snapshot(): Snapshot {
  return { settings, maps, catalog: amxx.catalog, amxxAvailable: amxx.available(bundle),
    gamedataMismatch: amxx.gamedataMismatch(root, bundle), installed: installed(root), botsInstalled: botsInstalled(root),
    address: address(), state: server.state, logs: server.logs, hasTray }
}

function hideWindow() {
  if (!tray.current() || quitting || background) return
  background = true
  win.hide()
  if (mac) {
    app.dock?.hide()
    // macOS may ignore a second hide within a second of the first.
    dockRetry = setTimeout(() => {
      if (background && !quitting && app.dock?.isVisible()) app.dock?.hide()
    }, 1100)
  }
}

function showWindow() {
  if (!win || win.isDestroyed() || quitting) return
  const hidden = background
  background = false
  clearTimeout(dockRetry)
  if (mac && !app.dock?.isVisible()) app.dock?.show()
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  if (hidden) win.webContents.send('refresh', snapshot())
}

function start() {
  requireIdle()
  return server.start(settings)
}

function refreshTray() {
  if (!hasTray || quitting) return
  tray.refresh({ state: server.state, settings, installed: installed(root), installing: !!installation }, {
    show: showWindow,
    start: () => { if (!server.run && !installation && !quitting) start() },
    stop: () => server.stop(),
    copy: () => clipboard.writeText(address())
  })
}

function handle(channel: string, action: (arg: unknown) => unknown): void {
  ipcMain.handle(channel, async (event: IpcMainInvokeEvent, arg: unknown) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url !== pathToFileURL(page).href) throw Error('Invalid sender.')
    try {
      return { result: await action(arg) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  })
}

function requireIdle() {
  if (server.run || installation || quitting) throw Error('Wait for the current operation to finish.')
}

function configure() {
  try {
    if (fs.existsSync(file)) {
      const previous = JSON.parse(fs.readFileSync(file, 'utf8'))
      settings = validate(previous)
      if (amxx.supported && JSON.stringify(previous.amxx) !== JSON.stringify(settings.amxx)) {
        try {
          saveSettings(file, settings)
        } catch (error) {
          server.log('Could not persist the plugin upgrade. ' + (error instanceof Error ? error.message : String(error)), 'error')
        }
      }
    } else if (!app.isPackaged) {
      const local = path.join(app.getAppPath(), 'server-data')
      if (fs.existsSync(local)) settings.folder = local
    }
  } catch {
    server.log('Could not read settings. Using defaults.', 'error')
  }
  server.log('Outpost initialized.')
  server.log(installed(root) ? 'Xash3D engine installed.' : 'Install the Xash3D engine in Settings.')
  try {
    checkData(settings.folder, settings.map)
    server.log('Counter-Strike 1.6 game files found.', 'success')
    if (installed(root)) server.log('Ready to start your server.')
  } catch (e) {
    server.log(e instanceof Error ? e.message : String(e))
  }

  handle('snapshot', snapshot)
  handle('hide', hideWindow)
  handle('browse', async () => {
    requireIdle()
    const { filePaths } = await dialog.showOpenDialog(win, {
      title: 'Choose the folder containing cstrike and valve', properties: ['openDirectory']
    })
    if (filePaths[0]) selectedFolder = filePaths[0]
    return filePaths[0]
  })
  handle('save', input => {
    if (server.state.status !== 'Online') requireIdle()
    const next = validate(input)
    const data = input as Partial<Settings>
    if (amxx.supported && (!data.amxx?.enabled || amxx.required.some(id => !data.amxx?.plugins.includes(id)))) {
      throw Error('AMX Mod X and all locked plugins are required on this server.')
    }
    if (server.run && ((['folder', 'port', 'lan', 'slots', 'map'] as const).some(key => settings[key] !== next[key]) ||
        JSON.stringify(settings.amxx) !== JSON.stringify(next.amxx))) {
      throw Error('Stop the server to change startup settings.')
    }
    if (next.amxx.enabled && !amxx.available(bundle)) throw Error('AMX Mod X is unavailable in this build.')
    const missing = next.amxx.enabled ? amxx.unavailable(bundle, next.amxx.plugins) : undefined
    if (missing) throw Error(`${missing.name} is not in this build yet.`)
    if (next.folder !== settings.folder && next.folder !== selectedFolder) throw Error('Use Browse to choose game data.')
    if (next.folder) checkMaps(next)
    if (next.bots.enabled && !botsInstalled(root)) throw Error('Download YaPB to add bots.')
    settings = saveAndRefresh(file, root, next, !!server.run)
    if (server.run) server.configure(settings)
    else server.update('Offline')
    server.log('Server settings saved.', 'success')
    refreshTray()
    return snapshot()
  })
  /** Runs a download into the engine folder while nothing else runs, and logs a failure as well as returning it. */
  async function download(task: typeof install): Promise<Snapshot> {
    requireIdle()
    controller = new AbortController()
    installation = task(root, server.log.bind(server), controller.signal)
    refreshTray()
    try {
      await installation
      return snapshot()
    } catch (error) {
      server.log(error instanceof Error ? error.message : String(error), 'error')
      throw error
    } finally {
      installation = null
      refreshTray()
    }
  }
  handle('install', () => installed(root) ? snapshot() : download(install))
  handle('installBots', () => botsInstalled(root) ? snapshot() : download(installBots))
  handle('start', start)
  handle('stop', () => server.stop())
  handle('changeMap', map => server.changeMap(String(map)))
  handle('command', text => server.command(text))
  handle('clear', () => { server.logs = [] })
  handle('copy', type => clipboard.writeText(type === 'address' ? address() :
    server.logs.map(entry => new Date(entry.time).toLocaleTimeString() + '  ' + entry.message).join('\n')))
}

async function open() {
  configure()
  win = new BrowserWindow({
    title: 'Outpost', width: 1060, height: 800, minWidth: 760, minHeight: 640,
    backgroundColor: '#3e4637', autoHideMenuBar: true,
    ...(mac && { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 13 } }),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  for (const topic of ['state', 'log']) {
    server.on(topic, (data: unknown) => {
      if (!background && !win.isDestroyed()) win.webContents.send(topic, data)
    })
  }
  if (hasTray) {
    tray.create(showWindow)
    refreshTray()
    server.on('state', refreshTray)
    win.on('minimize', hideWindow)
    win.on('close', event => {
      if (quitting) return
      event.preventDefault()
      hideWindow()
    })
  }
  await win.loadFile(page)
}

// The desktop test drives the tray menu; it sets OUTPOST_TEST to reach it.
if (process.env.OUTPOST_TEST) Object.assign(globalThis, { outpostTray: tray })

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', showWindow)
  app.on('activate', showWindow)
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', tray.destroy)
  app.on('before-quit', event => {
    quitting = true
    if (!server.run && !installation) return
    event.preventDefault()
    if (shutdown) return
    controller?.abort()
    shutdown = Promise.allSettled([installation, server.stop()]).then(() => app.quit())
  })
  app.whenReady().then(open)
}
