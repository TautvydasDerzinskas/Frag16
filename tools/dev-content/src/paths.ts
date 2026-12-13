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

/** The dev game server's own game directory (tools/dev-bridge server.ts): Outpost's plugin files live here. */
export const SERVER_DIR = join(ROOT, ".cache", "dev-server", "engine", "cstrike");

/** Game files any match opens (packages/content/data/base-files.txt). */
export const BASE_LIST = readFileSync(join(ROOT, "packages", "content", "data", "base-files.txt"), "utf8")
  .split("\n")
  .filter((line) => line && !line.startsWith("#"));
