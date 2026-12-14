// Sandboxed preload: gives the window `window.frag16` (src/shared/api.ts), and nothing else of Electron or Node.
// Bundled to CommonJS, as sandboxed preloads require.
import { contextBridge, ipcRenderer, type IpcRendererEvent, webFrame } from "electron";
import { type Answer, type ClientApi, EVENTS, INVOKE, SEND } from "../shared/api";

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const answer = (await ipcRenderer.invoke(channel, ...args)) as Answer<T>;
  if ("error" in answer) throw Error(answer.error);
  return answer.result;
}

function subscribe<T extends unknown[]>(channel: string) {
  return (callback: (...args: T) => void) => {
    const listener = (_event: IpcRendererEvent, ...args: unknown[]) => callback(...(args as T));
    ipcRenderer.on(channel, listener);
    return () => void ipcRenderer.removeListener(channel, listener);
  };
}

const version = process.argv.find((arg) => arg.startsWith("--frag16-version="))?.slice("--frag16-version=".length);

const api: ClientApi = {
  platform: process.platform,
  version: version ?? "dev",
  gameFiles: {
    status: () => invoke(INVOKE.gameFilesStatus),
    install: () => invoke(INVOKE.gameFilesInstall),
    stop: () => invoke(INVOKE.gameFilesStop),
    choose: () => invoke(INVOKE.gameFilesChoose),
    onChange: subscribe(EVENTS.gameFiles),
  },
  servers: {
    list: (refresh) => invoke(INVOKE.serversList, refresh === true),
    probe: (address) => invoke(INVOKE.serversProbe, address),
    players: (address) => invoke(INVOKE.serversPlayers, address),
  },
  links: {
    take: () => invoke(INVOKE.linksTake),
    onLink: subscribe(EVENTS.link),
  },
  game: {
    prepare: (address) => invoke(INVOKE.gamePrepare, address),
    onPrepare: subscribe(EVENTS.prepare),
    open: (address) => invoke(INVOKE.gameOpen, address),
    send: (id, datagram) => ipcRenderer.send(SEND.gameSend, id, datagram),
    close: (id) => ipcRenderer.send(SEND.gameClose, id),
    onDatagram: subscribe(EVENTS.datagram),
    onClosed: subscribe(EVENTS.closed),
    // A page may go full screen only from a click or a key. Script run with Electron's userGesture counts as one, for
    // the few seconds a click would (Chromium's user activation): this runs none of its own, it only lends the page that.
    allowFullscreen: () => webFrame.executeJavaScript("void 0", true).then(() => undefined),
  },
};

contextBridge.exposeInMainWorld("frag16", api);
