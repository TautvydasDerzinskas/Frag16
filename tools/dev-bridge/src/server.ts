// Runs a real CS 1.6 dedicated server for local web-client testing, using the engine that Outpost
// installed on this machine. The engine is copied into .cache so the server writes nothing into
// Outpost's folders, and game data is read through -rodir, read only.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SOURCE = resolve(process.env.OUTPOST_ENGINE ?? join(homedir(), "Library", "Application Support", "Outpost", "engine-v1"));
const GAME_DIR = resolve(process.env.GAME_DATA_DIR ?? join(ROOT, "apps", "outpost", "server-data"));
const ENGINE = join(ROOT, ".cache", "dev-server", "engine");
const PORT = process.env.SERVER_PORT ?? "27115";
const MAP = process.env.MAP ?? "de_dust2";

if (process.platform !== "darwin") throw new Error("This launcher expects macOS; set OUTPOST_ENGINE and adapt the library path for other systems.");
for (const [label, path] of [["Outpost engine", join(SOURCE, "xash3d")], ["game data", join(GAME_DIR, "cstrike", "liblist.gam")]] as const) {
  if (!existsSync(path)) throw new Error(`Missing ${label}: ${path}`);
}
if (!existsSync(join(ENGINE, "xash3d"))) {
  mkdirSync(dirname(ENGINE), { recursive: true });
  cpSync(SOURCE, ENGINE, { recursive: true, verbatimSymlinks: true });
  console.log(`Copied the engine to ${ENGINE}`);
}

const args = ["-dedicated", "-nowriteconfig", "-noip6", "-ip", "127.0.0.1", "-port", PORT, "-rodir", GAME_DIR, "-game", "cstrike",
  "+sv_lan", "1", "+public", "0", "+maxplayers", "8", "+map", MAP];
const child = spawn(join(ENGINE, "xash3d"), args, {
  cwd: ENGINE,
  stdio: "inherit",
  env: { ...process.env, DYLD_LIBRARY_PATH: ENGINE, DYLD_FRAMEWORK_PATH: ENGINE },
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
