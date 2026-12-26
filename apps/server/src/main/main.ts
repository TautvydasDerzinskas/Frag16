// Electron main process. Bundled to dist/main.cjs; __dirname is dist/, next to ui/, preload.cjs and the tray icons.
// It gives the controller a window, a tray, a folder picker and the clipboard.
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, clipboard, dialog, ipcMain, type IpcMainInvokeEvent, shell } from 'electron'
import { repositoryLink } from '../../../../packages/protocol/src/releases.ts'
import { channels } from '../shared/types.ts'
import * as amxx from '../games/cs16/amxx.ts'
import { type Controller, createController } from './controller.ts'
import { GITHUB_RELEASES } from '../../../../packages/protocol/src/githubReleases.ts'
import { legacyUserData, moveLegacyUserData } from './legacy.ts'
import { PACK_FOLDER, packAt } from '../games/cs16/map-pack.ts'
import { createServices, servicesPort } from './services.ts'
import { registryUrl } from './registry.ts'
import * as tray from './tray.ts'

const page = path.join(__dirname, 'ui', 'index.html')
/** Where the app keeps what it ships beside its code: its resources, or build/ in a checkout. */
const resources = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'build')
const bundle = amxx.supported ? path.join(resources, amxx.bundleName) : null
const pack = packAt(path.join(resources, PACK_FOLDER))
let controller: Controller
let win: BrowserWindow
let quitting = false
let shutdown: Promise<void> | undefined
let dockRetry: NodeJS.Timeout | undefined
let background = false
const mac = process.platform === 'darwin'
// On Linux the tray shows where the desktop hosts status icons (KDE, XFCE, Ubuntu's GNOME). Where none does, starting
// Frag16 Server again brings the hidden window back (second-instance).
const hasTray = ['darwin', 'win32', 'linux'].includes(process.platform)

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
  if (hidden) win.webContents.send('refresh', controller.snapshot())
}

function refreshTray() {
  if (!hasTray || quitting) return
  tray.refresh(
    {
      state: controller.server.state,
      settings: controller.settings(),
      installed: controller.installed(),
      installing: controller.installing()
    },
    {
      show: showWindow,
      start: controller.startIfIdle,
      stop: () => controller.server.stop(),
      copy: () => clipboard.writeText(controller.address())
    }
  )
}

function handle(channel: string, action: (arg: unknown) => unknown): void {
  ipcMain.handle(channel, async (event: IpcMainInvokeEvent, arg: unknown) => {
    if (
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== pathToFileURL(page).href
    )
      throw Error('Invalid sender.')
    try {
      return { result: await action(arg) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  })
}

function configure() {
  // An install from before the rename to Frag16 Server keeps its engine and settings.
  const legacy = legacyUserData(app.getPath('appData'), app.getPath('userData'), app.getName())
  if (legacy) moveLegacyUserData(legacy, app.getPath('userData'))
  controller = createController({
    root: path.join(app.getPath('userData'), 'engine-v1'),
    file: path.join(app.getPath('userData'), 'server.json'),
    bundle,
    pack,
    packFetch: fetch,
    hasTray,
    defaultFolder: app.isPackaged ? undefined : path.join(app.getAppPath(), 'server-data'),
    pick: async () => {
      const { filePaths } = await dialog.showOpenDialog(win, {
        title: 'Choose the folder containing cstrike and valve',
        properties: ['openDirectory']
      })
      return filePaths[0]
    },
    changed: refreshTray,
    services: createServices(servicesPort(), registryUrl(process.env.FRAG16_REGISTRY)),
    directDir: path.join(
      app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked', 'dist') : __dirname,
      'direct'
    ),
    registry: registryUrl(process.env.FRAG16_REGISTRY),
    version: app.getVersion(),
    install: 'desktop',
    releases: GITHUB_RELEASES
  })
  for (const channel of channels) {
    const action = controller.handlers[channel]
    handle(channel, channel === 'copy' ? kind => clipboard.writeText(String(action(kind))) : action)
  }
  handle('hide', hideWindow)
}

async function open() {
  configure()
  win = new BrowserWindow({
    title: 'Frag16 Self-hosted Server',
    width: 1060,
    height: 800,
    minWidth: 760,
    minHeight: 640,
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    ...(mac && { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 } }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  // The window opens no windows of its own. What's new links to Frag16's releases, pull requests and installers on
  // GitHub: those, and nothing else, open in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    const link = repositoryLink(url)
    if (link) void shell.openExternal(link)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  for (const topic of ['state', 'log', 'progress', 'refresh']) {
    controller.server.on(topic, (data: unknown) => {
      if (!background && !win.isDestroyed()) win.webContents.send(topic, data)
    })
  }
  if (hasTray) {
    tray.create(showWindow)
    refreshTray()
    controller.server.on('state', refreshTray)
    win.on('minimize', hideWindow)
    win.on('close', event => {
      if (quitting) return
      event.preventDefault()
      hideWindow()
    })
  }
  await win.loadFile(page)
}

// The desktop test drives the tray menu; it sets FRAG16_TEST to reach it.
if (process.env.FRAG16_TEST) Object.assign(globalThis, { frag16Tray: tray })

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', showWindow)
  app.on('activate', showWindow)
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', tray.destroy)
  app.on('before-quit', event => {
    quitting = true
    if (!controller) return
    const active = controller.active()
    const closed = controller.close()
    if (!active) return
    event.preventDefault()
    shutdown ??= closed.then(() => app.quit())
  })
  app.whenReady().then(open)
}
