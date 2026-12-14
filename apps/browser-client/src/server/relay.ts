// The game's link from a browser to a server: a WebSocket from the page, one message per datagram, as Frag16 Server's
// own play page carries them (apps/play bridge.ts), and a UDP socket from here to the server, connected to it so it
// takes datagrams from that server alone (apps/client udp.ts, as Frag16's game client sends them). The router has
// checked the page's origin and that frag16.com lists the server; the relay keeps the link within its limits:
// - each link may send only so fast (limits.ts), which a game never reaches and a flood always does;
// - datagrams that would wait behind a megabyte for a slow browser are dropped, as UDP drops them;
// - a link that carries nothing either way for two minutes is closed, and so is a browser that stops answering pings
//   (a reverse proxy closes a WebSocket that's quiet for a minute or two; the pings keep a waiting player's open).
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { type RawData, type WebSocket, WebSocketServer } from "ws";
import { type GameLink, openLink } from "../../../client/src/main/udp.ts";
import type { ServerAddress } from "../contract";
import { type LinkLimits, tokenBucket } from "./limits";

/** A UDP datagram's largest size. */
const MAX_DATAGRAM = 65_507;
/** Past this much waiting to reach a slow browser, datagrams are dropped. */
const MAX_BUFFERED = 1024 * 1024;

export type RelayOptions = {
  limits: LinkLimits;
  /** Datagrams a second a link may send, and how many may come at once. A game sends about 100 a second. */
  packets?: { rate: number; burst: number };
  /** Bytes a second a link may send, and at once. A game's moves are small; a spray's upload is the most it sends. */
  bytes?: { rate: number; burst: number };
  idleMs?: number;
  pingMs?: number;
  open?: typeof openLink;
  log?: (line: string) => void;
};

/** Refuses an upgrade with `status`, as a plain HTTP response. */
export function refuse(socket: Duplex, status: number, reason: string): void {
  const body = `${reason}\n`;
  socket.end(
    `HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\n` +
      `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`,
  );
}

const datagram = (data: RawData): Buffer =>
  Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);

export function createRelay({
  limits,
  packets = { rate: 200, burst: 400 },
  bytes = { rate: 64 * 1024, burst: 256 * 1024 },
  idleMs = 120_000,
  pingMs = 25_000,
  open = openLink,
  log = () => {},
}: RelayOptions) {
  const server = new WebSocketServer({ noServer: true, maxPayload: MAX_DATAGRAM, perMessageDeflate: false });

  function link(ws: WebSocket, target: ServerAddress, release: () => void): void {
    const sendPackets = tokenBucket(packets.rate, packets.burst);
    const sendBytes = tokenBucket(bytes.rate, bytes.burst);
    let udp: GameLink | undefined;
    let closed = false;
    let alive = true;
    let lastTraffic = Date.now();
    // Datagrams the page sent before the UDP socket was ready: a handful at most, the join's first.
    const early: Buffer[] = [];

    const timer = setInterval(() => {
      if (!alive || Date.now() - lastTraffic > idleMs) return ws.terminate();
      alive = false;
      ws.ping();
    }, pingMs);
    const finish = () => {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      udp?.close();
      release();
    };

    ws.on("pong", () => (alive = true));
    ws.on("close", finish);
    ws.on("error", finish);
    ws.on("message", (data, binary) => {
      if (!binary || closed) return;
      const packet = datagram(data);
      if (!sendPackets.take() || !sendBytes.take(packet.length)) return;
      lastTraffic = Date.now();
      if (udp) udp.send(packet);
      else if (early.length < 32) early.push(packet);
    });

    open(target.host, target.port, {
      onDatagram(packet) {
        lastTraffic = Date.now();
        if (ws.readyState === ws.OPEN && ws.bufferedAmount < MAX_BUFFERED) ws.send(packet);
      },
      onClose(reason) {
        log(`a link to ${target.host}:${target.port} failed: ${reason}`);
        ws.close(1011, "The link to the game server failed.");
      },
    }).then(
      (opened) => {
        if (closed) return opened.close();
        udp = opened;
        for (const packet of early.splice(0)) opened.send(packet);
      },
      () => ws.close(1011, "The link to the game server failed."),
    );
  }

  return {
    /**
     * Takes over a WebSocket upgrade from `client` (an address) to `target`, a server the router checked frag16.com
     * lists: a link, or 503 when the service holds as many links as it may.
     */
    upgrade(req: IncomingMessage, socket: Duplex, head: Buffer, target: ServerAddress, client: string): void {
      const release = limits.take(client);
      if (!release) return refuse(socket, 503, "Too many players are linked right now");
      socket.once("close", release);
      server.handleUpgrade(req, socket, head, (ws) => link(ws, target, release));
    },
    /** Links open now. */
    get size(): number {
      return limits.size;
    },
    /** Closes every link: the service is stopping. */
    close(): void {
      for (const ws of server.clients) ws.close(1001, "The service is restarting.");
      server.close();
    },
  };
}

export type Relay = ReturnType<typeof createRelay>;
