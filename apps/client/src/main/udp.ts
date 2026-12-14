// The game's link to a server: one UDP socket per join, connected to the server, so it takes datagrams from that
// server alone, sent straight there over the internet as a native game client sends them. The game in the window
// (lib/game/session) hands each datagram the engine sends to the main process, and gets the server's back.
import dgram from "node:dgram";
import { isIPv4 } from "node:net";

/** A UDP datagram's largest size. */
const MAX_DATAGRAM = 65_507;

export type GameLink = {
  send(datagram: Uint8Array): void;
  close(): void;
};

export type LinkEvents = {
  onDatagram: (datagram: Uint8Array) => void;
  /** Once, when the socket fails after it opened. */
  onClose: (reason: string) => void;
};

/** Opens a link to the server at `host` (an IPv4 address) and `port`. Rejects when the socket can't be made. */
export function openLink(host: string, port: number, events: LinkEvents): Promise<GameLink> {
  if (!isIPv4(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    return Promise.reject(Error("Not a server address."));
  }
  const socket = dgram.createSocket("udp4");
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    socket.close();
  };
  return new Promise((resolve, reject) => {
    socket.once("error", (error) => {
      close();
      reject(error);
    });
    socket.connect(port, host, () => {
      socket.removeAllListeners("error");
      socket.on("error", (error) => {
        close();
        events.onClose(`The connection to the server failed: ${error.message}`);
      });
      socket.on("message", (datagram) => events.onDatagram(datagram));
      resolve({
        send(datagram) {
          if (!closed && datagram.length > 0 && datagram.length <= MAX_DATAGRAM) socket.send(datagram);
        },
        close,
      });
    });
  });
}
