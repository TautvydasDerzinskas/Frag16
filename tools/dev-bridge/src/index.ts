// Local Next.js pages request a ticket over HTTP, then play over the same QUIC server as Docker.
import { createServer } from "node:http";
import type { LocalPlay } from "../../../packages/protocol/src/webPlay.ts";
import { identity } from "../../../apps/server/src/main/certificate.ts";
import { listenForPlay } from "../../../apps/server/src/main/direct.ts";
import { localAccess } from "../../../apps/server/src/main/local-play.ts";

const servicePort = Number(process.env.BRIDGE_PORT ?? 4101);
const target = /^127\.0\.0\.1:(\d+)$/.exec(process.env.TARGET ?? "127.0.0.1:27115");
const gamePort = Number(target?.[1]);
if (
  ![servicePort, gamePort].every((port) => Number.isInteger(port) && port >= 1024 && port <= 65535) ||
  servicePort === gamePort
)
  throw Error("Set TARGET to 127.0.0.1:<port> and BRIDGE_PORT to a different port.");
const host = "127.0.0.1";
const local = localAccess();
const key = await identity(Date.now());
await listenForPlay(servicePort, host, "", new Map([[gamePort, { local, sessions: new Set() }]]), key);
createServer((req, res) => {
  const origin = req.headers.origin ?? "";
  const ticket = local.issue(origin);
  if (req.method !== "POST" || req.url !== "/" || !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || !ticket)
    return res.writeHead(403).end();
  res.writeHead(200, {
    "Access-Control-Allow-Origin": origin,
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify({ gamePort, servicePort, ticket, fingerprints: [key.fingerprint] } satisfies LocalPlay));
}).listen(servicePort, host, () =>
  console.log(`dev bridge: http://${host}:${servicePort} and WebTransport -> UDP ${host}:${gamePort}`),
);
