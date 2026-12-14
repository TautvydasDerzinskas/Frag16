// The game's transport in the client (lib/game/transport): datagrams go to the main process, which sends them to the
// server over UDP (src/main/links.ts), and the server's come back the same way. No WebSocket, no bridge in between.
import type { Transport } from "@/lib/game/transport/types";
import type { ClientApi } from "../shared/api";

export function linkTransport(game: ClientApi["game"], address: string): Transport {
  let id: number | undefined;
  let closed = false;
  const onDatagram: ((datagram: ArrayBuffer) => void)[] = [];
  const onClose: ((reason: string) => void)[] = [];
  const stop: (() => void)[] = [
    game.onDatagram((from, datagram) => {
      if (from !== id) return;
      const copy = datagram.buffer.slice(datagram.byteOffset, datagram.byteOffset + datagram.byteLength) as ArrayBuffer;
      for (const listener of onDatagram) listener(copy);
    }),
    game.onClosed((from, reason) => {
      if (from !== id || closed) return;
      finish();
      for (const listener of onClose) listener(reason);
    }),
  ];

  function finish(): void {
    closed = true;
    for (const unsubscribe of stop.splice(0)) unsubscribe();
  }

  const ready = game.open(address).then((opened) => {
    if (closed) {
      game.close(opened);
      throw Error("The link to the server was closed.");
    }
    id = opened;
  });
  ready.catch(() => finish());

  return {
    ready,
    send(datagram) {
      // Only the datagram's own bytes. The engine's datagram is a view into its whole memory, and the preload's bridge
      // and Electron's IPC copy a view's entire buffer: hundreds of megabytes a packet, which held the game to a few
      // frames a second.
      if (id !== undefined && !closed) game.send(id, datagram.slice());
    },
    onDatagram: (listener) => void onDatagram.push(listener),
    onClose: (listener) => void onClose.push(listener),
    close() {
      if (closed) return;
      if (id !== undefined) game.close(id);
      finish();
    },
  };
}
