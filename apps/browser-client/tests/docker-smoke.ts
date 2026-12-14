// Runs the Docker image as play.frag16.com does and checks it end to end, on this machine's network, against
// stand-ins: a server list naming one server at 127.0.0.1, and that server's port, which echoes UDP and lists one file
// of its own over HTTP as a Frag16 Server's game port does. With the game data mounted, the service is ready without
// Steam; it runs as a user, not root; its own address sends a visitor to the site; it answers a listed server's
// status to frag16.com's page and refuses an unlisted one; its manifests list the map's files, the map pack's maps and
// the server's own file, each fetched whole; a player's packets go through its link and back, and another site's page
// is refused one; and the container stops cleanly on SIGTERM. CI runs it on the image it built.
//   node apps/browser-client/tests/docker-smoke.ts <image> <folder holding valve and cstrike>
import assert from "node:assert/strict";
import { execFile as execFileCallback } from "node:child_process";
import { createHash } from "node:crypto";
import dgram from "node:dgram";
import { createServer, type Server } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { WebSocket } from "ws";
import { PACK_MAPS } from "../../../packages/protocol/src/maps.ts";

const execFile = promisify(execFileCallback);
const [image, game] = process.argv.slice(2);
if (!image || !game) throw Error("Usage: node tests/docker-smoke.ts <image> <game data folder>");
const NAME = "frag16-browser-client-smoke";
const SERVICE = "http://127.0.0.1:18081";
const LIST_PORT = 18099;
const GAME_PORT = 27199;
const SERVER = `127.0.0.1:${GAME_PORT}`;
const SITE = "https://frag16.com";
const OWN_FILE = { path: "sound/frag16/smoke.wav", data: Buffer.from("RIFF frag16 smoke test") };

const docker = async (...args: string[]) =>
  (await execFile("docker", args, { maxBuffer: 64 * 1024 * 1024 })).stdout.trim();
const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

/** Waits until `check` returns something, polling each second, or fails saying what it waited for. */
async function until<T>(what: string, seconds: number, check: () => Promise<T | false | undefined>): Promise<T> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await delay(1000)) {
    const value = await check().catch(() => undefined);
    if (value !== undefined && value !== false) return value;
  }
  throw Error(`Timed out after ${seconds} s waiting for ${what}.`);
}

const listen = (server: Server, port: number) =>
  new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));

/** frag16.com's list, naming the one server. */
const list = createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      servers: [
        {
          id: "smoketest01",
          address: SERVER,
          country: null,
          name: "Smoke server",
          map: "de_dust2",
          players: 0,
          bots: 0,
          slots: 12,
          mode: "classic",
          version: "smoke",
          since: 0,
          checkedAt: 0,
        },
      ],
      generatedAt: Date.now(),
    }),
  );
});

/** The server's game port over TCP: its own files, as Frag16 Server lists them (/frag16/files). */
const files = createServer((req, res) => {
  if (req.url === "/frag16/files") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        version: 1,
        pack: null,
        files: [{ path: OWN_FILE.path, size: OWN_FILE.data.length, sha256: sha256(OWN_FILE.data) }],
      }),
    );
  } else if (req.url === `/${OWN_FILE.path}`) {
    res.writeHead(200, { "Content-Type": "application/octet-stream" });
    res.end(OWN_FILE.data);
  } else {
    res.writeHead(404).end();
  }
});

/** The server's game port over UDP: every datagram back to its sender. */
const udp = dgram.createSocket("udp4");
udp.on("message", (packet, from) => udp.send(packet, from.port, from.address));

/** The first datagram the service's link sends back for `packet`, from a page on `origin`. */
function throughLink(packet: Buffer, origin: string): Promise<Buffer> {
  const socket = new WebSocket(`${SERVICE.replace("http", "ws")}/servers/${SERVER}/socket`, { origin });
  return new Promise<Buffer>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("No answer came back through the link.")), 5000);
    socket.on("open", () => socket.send(packet));
    socket.on("message", (data) => {
      clearTimeout(timer);
      resolve(Buffer.from(data as Buffer));
    });
    socket.on("unexpected-response", (_req, res) => {
      clearTimeout(timer);
      reject(Error(`refused: ${res.statusCode}`));
    });
    socket.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  }).finally(() => socket.terminate());
}

/** Fetches a file the manifest lists, at `url` under the server's content, and checks it is that file whole. */
async function fetchListed(url: string, file: { size: number; sha256: string }): Promise<void> {
  const response = await fetch(`${SERVICE}/servers/${SERVER}/content/${url}`, { headers: { Origin: SITE } });
  assert.equal(response.status, 200, url);
  const data = new Uint8Array(await response.arrayBuffer());
  assert.equal(data.length, file.size, `${url} is whole`);
  assert.equal(sha256(data), file.sha256, `${url} is the file listed`);
}

type Listed = { path: string; size: number; sha256: string };
type Manifest = { files: Listed[]; custom: Listed[] };

async function manifest(map: string): Promise<Manifest> {
  const response = await fetch(`${SERVICE}/servers/${SERVER}/content/manifest.json?map=${map}`, {
    headers: { Origin: SITE },
  });
  assert.equal(response.status, 200, `the ${map} manifest`);
  return (await response.json()) as Manifest;
}

await listen(list, LIST_PORT);
await listen(files, GAME_PORT);
await new Promise<void>((resolve) => udp.bind(GAME_PORT, "127.0.0.1", resolve));
await docker("rm", "-f", NAME).catch(() => "");
try {
  await docker(
    "run",
    "-d",
    "--name",
    NAME,
    "--network",
    "host",
    "-e",
    "FRAG16_PORT=18081",
    "-e",
    `FRAG16_LIST_URL=http://127.0.0.1:${LIST_PORT}/`,
    "-e",
    `FRAG16_ORIGINS=${SITE}`,
    // The stand-in server is on this machine.
    "-e",
    "FRAG16_ALLOW_PRIVATE=1",
    "-v",
    `${game}:/data/game:ro`,
    image,
  );

  const health = await until("the service to be ready", 60, async () => {
    const body = (await (await fetch(`${SERVICE}/healthz`)).json()) as { ready: boolean; links: number };
    return body.ready && body;
  });
  assert.deepEqual(health, { ready: true, links: 0 });
  assert.match(await docker("logs", NAME), /map pack in \/opt\/frag16-browser-client\/map-pack/);
  console.log("The service is ready with the mounted game data and the image's map pack.");

  assert.notEqual(await docker("exec", NAME, "id", "-u"), "0", "the service doesn't run as root");

  const home = await fetch(`${SERVICE}/`, { redirect: "manual" });
  assert.equal(home.status, 302);
  assert.equal(home.headers.get("location"), `${SITE}/servers/`);
  console.log("Its own address sends a visitor to the site's server list.");

  const status = await fetch(`${SERVICE}/servers/${SERVER}/server.json`, { headers: { Origin: SITE } });
  assert.equal(status.status, 200);
  assert.equal(status.headers.get("access-control-allow-origin"), SITE);
  // The stand-in doesn't answer A2S_INFO, so the status is the list's.
  assert.equal(((await status.json()) as { name: string }).name, "Smoke server");
  const unlisted = await fetch(`${SERVICE}/servers/127.0.0.1:${GAME_PORT + 1}/server.json`, {
    headers: { Origin: SITE },
  });
  assert.equal(unlisted.status, 404);
  console.log("It answers a listed server's status, and refuses an unlisted server.");

  const dust2 = await manifest("de_dust2");
  const bsp = dust2.files.find((f) => f.path === "cstrike/maps/de_dust2.bsp");
  assert.ok(bsp, "the de_dust2 manifest lists its map");
  await fetchListed(`files/cstrike/maps/de_dust2.bsp?h=${bsp.sha256}`, bsp);
  const own = dust2.custom.find((f) => f.path.endsWith(OWN_FILE.path));
  assert.ok(own, "the manifest lists the server's own file");
  await fetchListed(`custom/${own.path}?h=${own.sha256}`, own);
  const packMap = PACK_MAPS[0]!;
  const pack = await manifest(packMap);
  assert.ok(
    pack.files.some((f) => f.path === `cstrike/maps/${packMap}.bsp`),
    `the ${packMap} manifest lists the map pack's map`,
  );
  console.log("Its manifests list the map's files, the map pack's maps and the server's own files, each served whole.");

  const packet = Buffer.from("\xff\xff\xff\xffsmoke test", "latin1");
  assert.deepEqual(await throughLink(packet, SITE), packet);
  await assert.rejects(throughLink(packet, "https://example.com"), /refused: 403/);
  console.log("A page on the site links to the server and back; another site's page is refused.");

  // Docker's stop sends SIGTERM: the service closes its links and exits well inside the 10 seconds before SIGKILL.
  const started = Date.now();
  await docker("stop", NAME);
  assert.ok(Date.now() - started < 9000, "the container stopped before Docker had to kill it");
  assert.equal(await docker("inspect", "-f", "{{.State.ExitCode}}", NAME), "0");
  console.log("The container stops cleanly on SIGTERM.");
} catch (error) {
  console.error(await docker("logs", NAME).catch(() => ""));
  throw error;
} finally {
  await docker("rm", "-f", NAME).catch(() => "");
  list.close();
  files.close();
  udp.close();
}
