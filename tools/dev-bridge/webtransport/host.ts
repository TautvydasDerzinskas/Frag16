import { join } from "node:path";
import { createServices } from "../../../apps/server/src/main/services.ts";
import { query } from "../../../apps/server/src/games/cs16/query.ts";
const dir = import.meta.dirname;
const port = 27115;
const game = process.env.GAME_DATA_DIR;
if (!game) throw Error("Set GAME_DATA_DIR to the local game folder.");
const container = process.env.LAB_DOCKER === "1";
let info = await query(port);
for (let tries = 0; !info && tries < 12; tries++) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  info = await query(port);
}
const current = info;
if (!current) throw Error("Start the local game on port 27115 first.");
const services = createServices(27116, "http://127.0.0.1:4175/api/servers");
await services.attach(
  port,
  container ? "0.0.0.0" : "127.0.0.1",
  {
    status: () => ({
      ...current,
      bots: current.bots ?? 0,
      mode: "classic",
      version: "dev",
      ...services.registration(port),
    }),
    file: () => undefined,
  },
  {
    dir: process.versions.electron ? join(process.cwd(), "apps/server/dist/direct") : join(dir, "direct"),
    game,
    server: container ? "/lab/engine/cstrike" : join(process.cwd(), ".cache/dev-server/engine/cstrike"),
    running: () => ({ ...current, port, amxx: !container }),
  },
  () => {},
);
console.log("WebTransport ready", services.registration(port));
