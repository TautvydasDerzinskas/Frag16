// play.frag16.com: links the web play page on frag16.com to the servers frag16.com lists, and sends it each server's
// game files. Settings come from the environment (config.ts); the Docker image (Dockerfile) sets its folders. It starts
// answering at once, and serves joins once Valve's game data is in its volume (downloaded on the first start).
import { createServer } from "node:http";
import { join } from "node:path";
import { buildFiles } from "@frag16/content/node";
import { probe } from "../../../client/src/main/a2s.ts";
import { createApp } from "./app";
import { readConfig } from "./config";
import { createRemoteContent } from "./content";
import { prepareGameData } from "./gameData";
import { createLinkLimits } from "./limits";
import { createListed } from "./listed";
import { createRelay } from "./relay";
import { createStatus } from "./status";

const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);
const config = readConfig(process.env, process.env.FRAG16_BUILD ?? import.meta.dirname);

let ready = false;
const content = createRemoteContent({
  data: {
    game: config.game,
    ...(config.mapPack ? { mapPack: config.mapPack } : {}),
    ...buildFiles({ engine: join(config.build, "engine"), client: join(config.build, "client") }),
    baseList: join(config.build, "base-files.txt"),
  },
  servers: config.servers,
  fetch: (url, init) => fetch(url, init),
  log,
});
const relay = createRelay({
  limits: createLinkLimits({ total: config.maxLinks, perAddress: config.maxLinksPerAddress }),
  log,
});
const app = createApp({
  origins: config.origins,
  site: config.site,
  clientIpHeader: config.clientIpHeader,
  listed: createListed({
    url: config.listUrl,
    fetch: (url, init) => fetch(url, init),
    allowPrivate: config.allowPrivate,
  }),
  status: createStatus({ ask: (host, port) => probe(host, port) }),
  content,
  relay,
  ready: () => ready,
  log,
});

const server = createServer({ requestTimeout: 60_000, headersTimeout: 10_000 }, app.request);
server.on("upgrade", app.upgrade);
server.listen(config.port, config.host, () =>
  log(`play service on ${config.host}:${config.port}, for ${config.origins.join(", ")}`),
);

const stop = new AbortController();
const sweep = () =>
  content.sweep().then(
    (gone) => gone.length && log(`removed the files of servers nobody played lately: ${gone.join(", ")}`),
    (error: unknown) => log(`the sweep failed: ${(error as Error).message}`),
  );
const sweeping = setInterval(sweep, SWEEP_EVERY_MS);

prepareGameData({ game: config.game, steamcmd: config.steamcmd, log, signal: stop.signal }).then(
  () => {
    ready = true;
    log(`game data in ${config.game}${config.mapPack ? `, map pack in ${config.mapPack}` : ", no map pack"}`);
    void sweep();
  },
  (error: unknown) => {
    log((error as Error).message);
    process.exitCode = 1;
    shutdown();
  },
);

function shutdown(): void {
  stop.abort();
  clearInterval(sweeping);
  relay.close();
  server.close();
  server.closeAllConnections();
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, shutdown);
