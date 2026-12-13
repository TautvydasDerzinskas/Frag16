// Sandboxed preload: exposes a small, typed API to the renderer. Bundled to CommonJS, as sandboxed preloads require.
import { contextBridge, ipcRenderer } from 'electron'
import {
  channels,
  type LogEntry,
  type OutpostApi,
  type Progress,
  type ServerState,
  type Snapshot
} from '../shared/types.ts'

const invoke = (name: string) => async (arg?: unknown) => {
  const { result, error } = (await ipcRenderer.invoke(name, arg)) as { result?: unknown; error?: string }
  if (error) throw Error(error)
  return result
}

const api = {
  mac: process.platform === 'darwin',
  web: false,
  ...Object.fromEntries(channels.map(name => [name, invoke(name)])),
  hide: () => ipcRenderer.invoke('hide'),
  playPage: async () => null,
  onState: (callback: (state: ServerState) => void) =>
    ipcRenderer.on('state', (_, data: ServerState) => callback(data)),
  onLog: (callback: (entry: LogEntry) => void) => ipcRenderer.on('log', (_, entry: LogEntry) => callback(entry)),
  onRefresh: (callback: (snapshot: Snapshot) => void) =>
    ipcRenderer.on('refresh', (_, data: Snapshot) => callback(data)),
  onProgress: (callback: (progress: Progress | null) => void) =>
    ipcRenderer.on('progress', (_, data: Progress | null) => callback(data))
} as unknown as OutpostApi

contextBridge.exposeInMainWorld('outpost', api)
