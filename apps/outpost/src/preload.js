const { contextBridge, ipcRenderer } = require('electron')

const api = { mac: process.platform === 'darwin' }
for (const name of ['snapshot', 'browse', 'save', 'install', 'start', 'stop', 'command', 'changeMap', 'clear', 'copy']) {
  api[name] = async arg => {
    const { result, error } = await ipcRenderer.invoke(name, arg)
    if (error) throw Error(error)
    return result
  }
}
api.onState = callback => ipcRenderer.on('state', (_, data) => callback(data))
api.onLog = callback => ipcRenderer.on('log', (_, entry) => callback(entry))
api.hide = () => ipcRenderer.invoke('hide')
api.onRefresh = callback => ipcRenderer.on('refresh', (_, data) => callback(data))
contextBridge.exposeInMainWorld('outpost', api)
