// A headless Outpost for local web-client testing. It uses Outpost's own engine installer, settings validation and
// launch plan (apps/outpost/src), so it runs the same server the desktop app runs, AMX Mod X plugins included
// (Apple Silicon only; elsewhere it starts without plugins).
// The engine lives in .cache/dev-server (writable); game data is read through -rodir and never written.
//
//   npm run dev:server                          de_dust2 on 127.0.0.1:27115 with the required plugins
//   AMXX_PLUGINS=war3ft npm run dev:server      add plugins (comma separated catalog IDs)
//   MAP=de_inferno SERVER_PORT=27116 npm run dev:server
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { amxxSettings } from "./amxx.js";

type Launch = { file: string; args: string[]; options: { cwd: string; env: NodeJS.ProcessEnv } };
type Outpost = {
  runtime: { installed(root: string): boolean; install(root: string, log: (line: string) => void): Promise<void> };
  config: { defaults(): Record<string, unknown> };
  launch: { plan(data: Record<string, unknown>, root: string, bundle: string | null): Launch };
  amxx: { supported: boolean; available(bundle: string | null, plugins?: string[]): boolean; catalog: { id: string }[] };
};

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const OUTPOST = join(ROOT, "apps", "outpost");
const load = createRequire(join(OUTPOST, "package.json"));
const outpost: Outpost = {
  runtime: load("./src/runtime.js"),
  config: load("./src/config.js"),
  launch: load("./src/launch.js"),
  amxx: load("./src/amxx.js"),
};

const GAME_DIR = resolve(process.env.GAME_DATA_DIR ?? join(OUTPOST, "server-data"));
const ENGINE = join(ROOT, ".cache", "dev-server", "engine");
const BUNDLE = outpost.amxx.supported ? join(OUTPOST, "build", "amxx-darwin-arm64") : null;
const PORT = Number(process.env.SERVER_PORT ?? 27115);
const MAP = process.env.MAP ?? "de_dust2";
const PLUGINS = (process.env.AMXX_PLUGINS ?? "").split(",").map((id) => id.trim()).filter(Boolean);

/** Where the desktop app keeps its engine, so a machine that already ran Outpost needn't download it again. */
function desktopEngine(): string {
  if (process.env.OUTPOST_ENGINE) return resolve(process.env.OUTPOST_ENGINE);
  const data = process.platform === "darwin" ? join(homedir(), "Library", "Application Support")
    : process.platform === "win32" ? (process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"))
    : (process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"));
  return join(data, "Outpost", "engine-v1");
}

if (!existsSync(join(GAME_DIR, "cstrike", "liblist.gam"))) {
  throw new Error(`No game data at ${GAME_DIR}. Run \`npm run setup\` or set GAME_DATA_DIR to the folder holding valve/ and cstrike/.`);
}
if (!outpost.runtime.installed(ENGINE)) {
  mkdirSync(dirname(ENGINE), { recursive: true });
  const local = desktopEngine();
  if (outpost.runtime.installed(local)) {
    cpSync(local, ENGINE, { recursive: true, verbatimSymlinks: true });
    console.log(`Copied Outpost's engine from ${local}`);
  } else {
    await outpost.runtime.install(ENGINE, (line) => console.log(line));
  }
}

const data = {
  ...outpost.config.defaults(),
  name: process.env.SERVER_NAME ?? "Outpost dev server",
  map: MAP,
  slots: 12,
  port: PORT,
  lan: false,
  folder: GAME_DIR,
  rotate: false,
  amxx: amxxSettings(BUNDLE, PLUGINS),
};
if (!BUNDLE && PLUGINS.length) console.warn(`AMX Mod X plugins need Apple Silicon. Starting without ${PLUGINS.join(", ")}.`);

let launch: Launch;
if (!BUNDLE || outpost.amxx.available(BUNDLE, PLUGINS)) {
  launch = outpost.launch.plan(data, ENGINE, BUNDLE);
} else {
  // On Apple Silicon Outpost always runs AMX Mod X, built by `npm run build:amxx`. Without that build, start a plain
  // server so the web client can still be tested.
  console.warn(`AMX Mod X isn't built${PLUGINS.length ? ` with ${PLUGINS.join(", ")}` : ""}: run \`npm run build:amxx --prefix apps/outpost\`. Starting without plugins.`);
  launch = {
    file: join(ENGINE, "xash3d"),
    args: ["-dedicated", "-nowriteconfig", "-noip6", "-ip", "127.0.0.1", "-port", String(PORT), "-rodir", GAME_DIR, "-game", "cstrike",
      "+sv_lan", "1", "+public", "0", "+maxplayers", "12", "+map", MAP],
    options: { cwd: ENGINE, env: { ...process.env, DYLD_LIBRARY_PATH: ENGINE, DYLD_FRAMEWORK_PATH: ENGINE } },
  };
}

console.log(`Starting ${MAP} on 127.0.0.1:${PORT}${BUNDLE && outpost.amxx.available(BUNDLE, PLUGINS) ? " with AMX Mod X" : ""}`);
const child = spawn(launch.file, launch.args, { ...launch.options, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
