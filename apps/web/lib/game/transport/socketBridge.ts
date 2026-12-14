// One WebSocket message per UDP datagram, to a bridge that passes them to the game server: tools/dev-bridge in
// development, or Frag16 Server's Docker image for the server it runs (apps/play).
import type { Transport } from "./types";

/**
 * `unreachable` is the error when the socket can't open: what to check. `Socket` is the browser's WebSocket unless the
 * page gives its own, as the web play page does once the engine's downloads have the page's WebSocket (apps/client
 * renderer/downloads.ts).
 */
export function socketBridge(url: string, unreachable: string, Socket: typeof WebSocket = WebSocket): Transport {
  const ws = new Socket(url);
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
      if (!opened) reject(new Error(unreachable));
    });
  });
  ws.addEventListener("close", () => {
    if (opened) closeListener?.("The connection to the server's bridge closed.");
  });
  return {
    ready,
    // The engine reuses its packet buffer, so a datagram that must wait for the socket is copied.
    send: (d) => (ws.readyState === Socket.OPEN ? ws.send(d as Uint8Array<ArrayBuffer>) : waiting.push(d.slice())),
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
