// The development transport: one WebSocket message per UDP datagram, to tools/dev-bridge.
import type { Transport } from "./types";

export function devBridge(url: string): Transport {
  const ws = new WebSocket(url);
  ws.binaryType = "arraybuffer";
  const waiting: Uint8Array[] = [];
  let closeListener: ((reason: string) => void) | undefined;
  let opened = false;
  const ready = new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => {
      opened = true;
      for (const d of waiting.splice(0)) ws.send(d as Uint8Array<ArrayBuffer>);
      resolve();
    });
    ws.addEventListener("error", () => {
      if (!opened) reject(new Error(`Can't reach the game bridge at ${url}. Is \`npm run dev:bridge\` running?`));
    });
  });
  ws.addEventListener("close", () => {
    if (opened) closeListener?.("The connection to the server's bridge closed.");
  });
  return {
    ready,
    // The engine reuses its packet buffer, so a datagram that must wait for the socket is copied.
    send: (d) => (ws.readyState === WebSocket.OPEN ? ws.send(d as Uint8Array<ArrayBuffer>) : waiting.push(d.slice())),
    onDatagram: (listener) => ws.addEventListener("message", (ev: MessageEvent<ArrayBuffer>) => listener(ev.data)),
    onClose: (listener) => {
      closeListener = listener;
    },
    close: () => {
      opened = false;
      ws.close();
    },
  };
}
