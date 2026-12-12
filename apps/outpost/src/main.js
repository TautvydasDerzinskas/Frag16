const { app, BrowserWindow, ipcMain, dialog, clipboard } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { maps, defaults, validate, saveSettings, lanAddress } = require('./config')
const { plan, checkData, checkMaps, writeConfig } = require('./launch')
const { installed, install } = require('./runtime')
const { Server } = require('./server')
const amxx = require('./amxx')
const tray = require('./tray')

const page = path.join(__dirname, 'ui', 'index.html')
const root = path.join(app.getPath('userData'), 'engine-v1')
const file = path.join(app.getPath('userData'), 'server.json')
const bundle = amxx.supported
  ? path.join(app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'build'), 'amxx-darwin-arm64')
  : null
const server = new Server(settings => plan(settings, root, bundle))
let settings = defaults()
let win, installation, controller, selectedFolder, quitting, shutdown, dockRetry
let background = false
const mac = process.platform === 'darwin'
const hasTray = mac || process.platform === 'win32'

function address() {
  return ((settings.lan && lanAddress()) || '127.0.0.1') + ':' + settings.port
}

function snapshot() {
  return { settings, maps, catalog: amxx.catalog, amxxAvailable: amxx.available(bundle),
    installed: installed(root), address: address(), state: server.state, logs: server.logs, hasTray }
}

function hideWindow() {
  if (!tray.menu || quitting || background) return
  background = true
  win.hide()
  if (mac) {
    app.dock.hide()
    // macOS may ignore a second hide within a second of the first.
    dockRetry = setTimeout(() => {
      if (background && !quitting && app.dock.isVisible()) app.dock.hide()
    }, 1100)
  }
}

function showWindow() {
  if (!win || win.isDestroyed() || quitting) return
  const hidden = background
  background = false
  clearTimeout(dockRetry)
  if (mac && !app.dock.isVisible()) app.dock.show()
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

function handle(channel, action) {
  ipcMain.handle(channel, async (event, arg) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url !== pathToFileURL(page).href) throw Error('Invalid sender.')
    try {
      return { result: await action(arg) }
    } catch (error) {
      return { error: error.message }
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
          server.log('Could not persist the plugin upgrade. ' + error.message, 'error')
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
    server.log(e.message)
  }

  handle('snapshot', snapshot)
  handle('hide', hideWindow)
  handle('browse', async () => {
    requireIdle()
    const { filePaths } = await dialog.showOpenDialog(win, {
      title: 'Choose the folder containing cstrike and valve', properties: ['openDirectory']
    })
    if (filePaths.length) selectedFolder = filePaths[0]
    return filePaths[0]
  })
  handle('save', data => {
    if (server.state.status !== 'Online') requireIdle()
    const next = validate(data)
    if (amxx.supported && (!data.amxx?.enabled || amxx.required.some(id => !data.amxx.plugins.includes(id)))) {
      throw Error('AMX Mod X and all locked plugins are required on this server.')
    }
    if (server.run && (['folder', 'port', 'lan', 'slots', 'map'].some(key => settings[key] !== next[key]) ||
        JSON.stringify(settings.amxx) !== JSON.stringify(next.amxx))) {
      throw Error('Stop the server to change startup settings.')
    }
    if (next.amxx.enabled && !amxx.available(bundle)) throw Error('AMX Mod X is unavailable in this build.')
    if (next.amxx.enabled && !amxx.available(bundle, next.amxx.plugins)) throw Error('War3FT is not in this build yet.')
    if (next.folder !== settings.folder && next.folder !== selectedFolder) throw Error('Use Browse to choose game data.')
    if (next.folder) checkMaps(next)
    if (server.run) writeConfig(root, next.name)
    settings = saveSettings(file, next)
    if (server.run) server.configure(settings)
    else server.update('Offline')
    server.log('Server settings saved.', 'success')
    refreshTray()
    return snapshot()
  })
  handle('install', async () => {
    requireIdle()
    if (installed(root)) return snapshot()
    controller = new AbortController()
    installation = install(root, server.log.bind(server), controller.signal)
    refreshTray()
    try {
      await installation
      return snapshot()
    } catch (error) {
      server.log(error.message, 'error')
      throw error
    } finally {
      installation = null
      refreshTray()
    }
  })
  handle('start', start)
  handle('stop', () => server.stop())
  handle('changeMap', map => server.changeMap(map))
  handle('command', text => server.command(text))
  handle('clear', () => { server.logs = [] })
  handle('copy', type => clipboard.writeText(type === 'address' ? address() :
    server.logs.map(entry => new Date(entry.time).toLocaleTimeString() + '  ' + entry.message).join('\n')))
}

async function open() {
  configure()
  win = new BrowserWindow({
    title: 'Outpost', width: 1060, height: 800, minWidth: 760, minHeight: 640,
    backgroundColor: '#101216', autoHideMenuBar: true,
    ...(mac && { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 20, y: 25 } }),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  for (const topic of ['state', 'log']) {
    server.on(topic, data => {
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
