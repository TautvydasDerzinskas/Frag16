// A headless Outpost for local web-client testing. It uses Outpost's own engine installer, settings validation and
// launch plan (apps/outpost/src/main), so it runs the same server the desktop app runs, AMX Mod X plugins included
// (where Outpost builds it: Apple Silicon and Linux x64; elsewhere it starts without plugins).
// The engine lives in .cache/dev-server (writable); game data is read through -rodir and never written.
//
//   npm run dev:server                          de_dust2 on 127.0.0.1:27115 with the required plugins
//   AMXX_PLUGINS=war3ft npm run dev:server      add plugins (comma separated catalog IDs)
//   BOTS=6 npm run dev:server                   YaPB bots fill the server to 6 players once someone joins
//   MAP=de_inferno SERVER_PORT=27116 npm run dev:server
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as amxx from "../../../apps/outpost/src/main/amxx.ts";
import { prepareBots } from "../../../apps/outpost/src/main/bots.ts";
import * as config from "../../../apps/outpost/src/main/config.ts";
import * as launcher from "../../../apps/outpost/src/main/launch.ts";
import type { Launch } from "../../../apps/outpost/src/main/launch.ts";
import * as runtime from "../../../apps/outpost/src/main/runtime.ts";
import { defaultBots } from "../../../apps/outpost/src/shared/game.ts";
import { amxxSettings } from "./amxx.js";
import { plainLaunch } from "./plain.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const OUTPOST = join(ROOT, "apps", "outpost");

const GAME_DIR = resolve(process.env.GAME_DATA_DIR ?? join(OUTPOST, "server-data"));
const ENGINE = join(ROOT, ".cache", "dev-server", "engine");
const BUNDLE = amxx.supported ? join(OUTPOST, "build", amxx.bundleName) : null;
const PORT = Number(process.env.SERVER_PORT ?? 27115);
const MAP = process.env.MAP ?? "de_dust2";
const PLUGINS = (process.env.AMXX_PLUGINS ?? "")
  .split(",")
  .map((id) => id.trim())
  .filter(Boolean);
const BOTS = Number(process.env.BOTS ?? 0);

/** Where the desktop app keeps its engine, so a machine that already ran Outpost needn't download it again. */
function desktopEngine(): string {
  if (process.env.OUTPOST_ENGINE) return resolve(process.env.OUTPOST_ENGINE);
  const data =
    process.platform === "darwin"
      ? join(homedir(), "Library", "Application Support")
      : process.platform === "win32"
        ? (process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"))
        : (process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"));
  return join(data, "Outpost", "engine-v1");
}

if (!existsSync(join(GAME_DIR, "cstrike", "liblist.gam"))) {
  throw new Error(
    `No game data at ${GAME_DIR}. Run \`npm run setup\` or set GAME_DATA_DIR to the folder holding valve/ and cstrike/.`,
  );
}
if (!runtime.installed(ENGINE)) {
  mkdirSync(dirname(ENGINE), { recursive: true });
  const local = desktopEngine();
  if (runtime.installed(local)) {
    cpSync(local, ENGINE, { recursive: true, verbatimSymlinks: true });
    console.log(`Copied Outpost's engine from ${local}`);
  } else {
    await runtime.install(ENGINE, (line) => console.log(line));
  }
}
// An engine installed before Outpost shipped bots lacks YaPB.
if (BOTS > 0 && !runtime.botsInstalled(ENGINE)) await runtime.installBots(ENGINE, (line) => console.log(line));

const data = {
  ...config.defaults(),
  name: process.env.SERVER_NAME ?? "Outpost dev server",
  map: MAP,
  slots: 12,
  port: PORT,
  lan: false,
  folder: GAME_DIR,
  rotate: false,
  amxx: amxxSettings(BUNDLE, PLUGINS),
  bots: { ...defaultBots(), enabled: BOTS > 0, fill: BOTS > 0 ? BOTS : defaultBots().fill },
};
if (!BUNDLE && PLUGINS.length)
  console.warn(`Outpost has no AMX Mod X build for this system. Starting without ${PLUGINS.join(", ")}.`);

let launch: Launch;
if (!BUNDLE || amxx.available(BUNDLE, PLUGINS)) {
  launch = launcher.plan(data, ENGINE, BUNDLE);
} else {
  // Where it is built for, Outpost always runs AMX Mod X, from `npm run build:amxx`. Without that build, start a plain
  // server so the web client can still be tested.
  console.warn(
    `AMX Mod X isn't built${PLUGINS.length ? ` with ${PLUGINS.join(", ")}` : ""}: run \`npm run build:amxx --prefix apps/outpost\`. Starting without plugins.`,
  );
  const { name, rules, bots } = config.validate(data);
  launch = plainLaunch(
    { engine: ENGINE, gameDir: GAME_DIR, port: PORT, map: MAP, name, rules, bots },
    launcher.writeConfig,
    prepareBots,
  );
}

console.log(
  `Starting ${MAP} on 127.0.0.1:${PORT}${BUNDLE && amxx.available(BUNDLE, PLUGINS) ? " with AMX Mod X" : ""}`,
);
const child = spawn(launch.file, launch.args, { ...launch.options, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
