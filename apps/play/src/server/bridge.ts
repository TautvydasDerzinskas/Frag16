// The game's link to the server: one WebSocket message per UDP datagram, as tools/dev-bridge carries them, to the game
// server on this machine. Each browser gets its own UDP socket, listening on 127.0.0.1 only and taking datagrams from
// the server's port alone, so nothing else can talk to the game through it.
import { createLinkLimits, tokenBucket } from "./limits";
import { createSocket } from "node:dgram";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { type RawData, type WebSocket, WebSocketServer } from "ws";

/** A UDP datagram's largest size. */
const MAX_DATAGRAM = 65_507;
/** Past this much waiting to reach a slow browser, datagrams are dropped, as UDP would drop them. */
const MAX_BUFFERED = 1024 * 1024;
const LOCAL = "127.0.0.1";

export type Bridge = {
  /** Takes over a WebSocket upgrade: the game's link to the server on `port()`, or 503 while there's none. */
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
  /** How many browsers are linked now. */
  open(): number;
};

const datagram = (data: RawData): Buffer =>
  Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);

function link(ws: WebSocket, port: number, done: () => void): void {
  const udp = createSocket("udp4");
  const packets = tokenBucket(200, 400);
  const bytes = tokenBucket(65536, 262144);
  let alive = true;
  let last = Date.now();
  const ping = setInterval(() => {
    if (!alive || Date.now() - last > 120_000) return ws.terminate();
    alive = false;
    ws.ping();
  }, 25_000);
  ws.on("pong", () => {
    alive = true;
  });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(ping);
    udp.close();
    done();
  };
  udp.on("message", (message, from) => {
    if (from.address !== LOCAL || from.port !== port) return;
    last = Date.now();
    if (ws.readyState === ws.OPEN && ws.bufferedAmount < MAX_BUFFERED) ws.send(message);
  });
  udp.on("error", () => ws.close(1011, "The link to the game server failed."));
  ws.on("message", (data, binary) => {
    if (!binary || closed) return;
    const message = datagram(data);
    if (!packets.take() || !bytes.take(message.length)) return;
    last = Date.now();
    udp.send(message, port, LOCAL);
  });
  ws.on("close", close);
  ws.on("error", close);
  udp.bind(0, LOCAL);
}

export function createBridge(port: () => number | undefined, perAddress = 48): Bridge {
  const server = new WebSocketServer({ noServer: true, maxPayload: MAX_DATAGRAM });
  const limits = createLinkLimits({ total: 48, perAddress });
  return {
    upgrade(req, socket, head) {
      const target = port();
      if (!target) {
        socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
        return;
      }
      const release = limits.take(req.socket.remoteAddress ?? "unknown");
      if (!release) {
        socket.end("HTTP/1.1 503 Busy\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
        return;
      }
      socket.once("close", release);
      server.handleUpgrade(req, socket, head, (ws) => {
        link(ws, target, release);
      });
    },
    open: () => limits.size,
  };
}
