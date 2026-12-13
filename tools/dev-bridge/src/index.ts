// Development-only stand-in for the per-host WebRTC bridge. It carries the browser engine's UDP
// packets to one local game server over a WebSocket: one WebSocket message is one UDP datagram.
// Production uses WebRTC data channels on each Frag16 Server host instead (see docs/game-client.md).
import { createSocket } from "node:dgram";
import { WebSocketServer, type RawData } from "ws";

const PORT = Number(process.env.BRIDGE_PORT ?? 4101);
const [host = "127.0.0.1", portText = "27115"] = (process.env.TARGET ?? "127.0.0.1:27115").split(":");
const targetPort = Number(portText);
if (host !== "127.0.0.1" || !Number.isInteger(targetPort)) throw new Error("TARGET must be 127.0.0.1:<port>");

const localOrigin = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const wss = new WebSocketServer({
  host: "127.0.0.1",
  port: PORT,
  maxPayload: 65536,
  verifyClient: ({ origin }: { origin?: string }) => !origin || localOrigin.test(origin),
});

wss.on("connection", (ws) => {
  const udp = createSocket("udp4");
  let up = 0;
  let down = 0;
  udp.on("message", (msg) => {
    down++;
    if (ws.readyState === ws.OPEN) ws.send(msg);
  });
  udp.on("error", (e) => {
    console.error("udp error:", e.message);
    ws.close(1011);
  });
  ws.on("message", (data: RawData, isBinary) => {
    if (!isBinary) return;
    up++;
    udp.send(Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer), targetPort, host);
  });
  ws.on("close", () => {
    udp.close();
    console.log(`browser left: ${up} packets up, ${down} down`);
  });
  console.log("browser connected");
});

console.log(`dev bridge: ws://127.0.0.1:${PORT} -> udp ${host}:${targetPort}`);
