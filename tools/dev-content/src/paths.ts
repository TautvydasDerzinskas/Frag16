import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const CS16_VERSION = "0.1.2";
export const VENDOR_DIR = join(ROOT, ".cache", "vendor", `cs16-client@${CS16_VERSION}`);
export const OUT_DIR = join(ROOT, "tools", "dev-content", "out");

/** The engine package's dist folder, resolved the way the web app resolves it (npm may or may not hoist it). */
const fromWeb = createRequire(join(ROOT, "apps", "web", "package.json"));
export const ENGINE_DIR = dirname(fromWeb.resolve("xash3d-fwgs/xash.wasm"));

/** A trusted game folder containing valve/ and cstrike/. Read only. */
export const GAME_DIR = resolve(process.env.GAME_DATA_DIR ?? join(ROOT, "apps", "outpost", "server-data"));

/**
 * The game server's own game directory, where Outpost's plugin files live: the dev game server's (tools/dev-bridge
 * server.ts), or another named by DEV_SERVER_DIR, such as the desktop app's engine-v1/cstrike.
 */
export const SERVER_DIR = resolve(
  process.env.DEV_SERVER_DIR ?? join(ROOT, ".cache", "dev-server", "engine", "cstrike"),
);

/** Game files any match opens (packages/content/data/base-files.txt). */
export const BASE_LIST = readFileSync(join(ROOT, "packages", "content", "data", "base-files.txt"), "utf8")
  .split("\n")
  .filter((line) => line && !line.startsWith("#"));
