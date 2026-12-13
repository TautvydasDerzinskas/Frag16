// Development-only file server for the engine spike (apps/web /dev/engine).
// Serves the engine build, the vendored Counter-Strike client and a trusted local game folder,
// read-only, on 127.0.0.1. Not for production: the real client gets game files from the host.
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, relative, resolve, sep } from "node:path";
import { readMapInfo } from "@outpost/content";
import { engineModules, type EngineModuleName } from "@outpost/protocol";
import { buildManifest, ENGINE_FILES as MODULE_FILES, gameFile, serverFile, trimmedWad } from "./manifest.js";
import { ENGINE_DIR, GAME_DIR, OUT_DIR, VENDOR_DIR } from "./paths.js";

const PORT = Number(process.env.DEV_CONTENT_PORT ?? 4100);
const HOST = "127.0.0.1";
const ENGINE_FILES = new Set([
  "xash.wasm",
  "filesystem_stdio.wasm",
  "libref_webgl2.wasm",
  "libref_soft.wasm",
  "valve/extras.pk3",
]);
const GAMES = ["valve", "cstrike"];
const SKIP_DIRS = new Set([
  "media",
  "overviews",
  "dlls",
  "cl_dlls",
  "addons",
  "save",
  "logs",
  "downloads",
  "custom",
  "SAVE",
]);
const SKIP_EXT = new Set([".dll", ".so", ".dylib", ".exe", ".bat", ".sh"]);
const SMALL_WAD = 2 * 1024 * 1024;

type Entry = { p: string; s: number };

function walk(dir: string, out: Entry[]) {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, d.name);
    if (d.isDirectory()) walk(full, out);
    else if (d.isFile()) out.push({ p: relative(GAME_DIR, full).split(sep).join("/"), s: statSync(full).size });
  }
}

let allFiles: Entry[] | undefined;
function listAll(): Entry[] {
  if (!allFiles) {
    allFiles = [];
    for (const g of GAMES) walk(join(GAME_DIR, g), allFiles);
  }
  return allFiles;
}

/** Spike include rules: generous, minus content a CS client never needs. The file-open log narrows it later. */
function spikeIndex(map: string) {
  const bspPath = join(GAME_DIR, "cstrike", "maps", `${map}.bsp`);
  if (!/^[a-z0-9_]+$/i.test(map) || !existsSync(bspPath)) throw new Error(`unknown map ${map}`);
  const info = readMapInfo(readFileSync(bspPath));
  const files = listAll().filter(({ p, s }) => {
    const parts = p.split("/");
    const top = parts[1] ?? "";
    const base = (parts.at(-1) ?? "").toLowerCase();
    if (SKIP_EXT.has(extname(base))) return false;
    if (parts.length > 2 && SKIP_DIRS.has(top)) return false;
    if (top === "maps") return base.startsWith(`${map.toLowerCase()}.`) || base === `${map.toLowerCase()}_detail.txt`;
    if (top === "gfx" && parts[2] === "env") return info.sky !== null && base.startsWith(info.sky);
    if (parts.length === 2 && base.endsWith(".wad")) return info.wads.includes(base) || s < SMALL_WAD;
    return true;
  });
  const total = files.reduce((n, f) => n + f.s, 0);
  return { map, sky: info.sky, wads: info.wads, total, files };
}

const TYPES: Record<string, string> = { ".wasm": "application/wasm", ".json": "application/json" };

function send(res: ServerResponse, status: number, body: string, type = "text/plain") {
  res.writeHead(status, { "Content-Type": type, "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" });
  res.end(body);
}

function sendBytes(res: ServerResponse, data: Uint8Array) {
  res.writeHead(200, {
    "Content-Type": "application/octet-stream",
    "Content-Length": data.length,
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  });
  res.end(data);
}

const isEngineModule = (name: string): name is EngineModuleName => (engineModules as readonly string[]).includes(name);

function sendFile(res: ServerResponse, file: string | undefined) {
  if (!file || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, "not found");
  res.writeHead(200, {
    "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
    "Content-Length": statSync(file).size,
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  });
  createReadStream(file).pipe(res);
}

/** Resolve a request path inside base, refusing anything that escapes it. */
function inside(base: string, rel: string): string | null {
  const full = resolve(base, rel);
  return full.startsWith(base + sep) ? full : null;
}

async function readBody(req: IncomingMessage, limit: number): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new Error("body too large");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${HOST}`);
    const path = decodeURIComponent(url.pathname);
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      return res.end();
    }
    // The content protocol (packages/protocol ContentManifest): what the game client downloads and caches.
    if (req.method === "GET" && path === "/content/manifest.json") {
      return send(
        res,
        200,
        JSON.stringify(buildManifest(url.searchParams.get("map") ?? "de_dust2")),
        "application/json",
      );
    }
    if (req.method === "GET" && path.startsWith("/content/engine/")) {
      const name = path.slice("/content/engine/".length).replace(/\.wasm$/, "");
      return isEngineModule(name) ? sendFile(res, MODULE_FILES[name]) : send(res, 404, "not found");
    }
    if (req.method === "GET" && path.startsWith("/content/files/")) {
      const wad = trimmedWad(url.searchParams.get("h") ?? "");
      return wad ? sendBytes(res, wad) : sendFile(res, gameFile(path.slice("/content/files/".length)));
    }
    if (req.method === "GET" && path.startsWith("/content/custom/")) {
      return sendFile(res, serverFile(path.slice("/content/custom/".length)));
    }
    if (req.method === "GET" && path.startsWith("/engine/")) {
      const name = path.slice("/engine/".length);
      return ENGINE_FILES.has(name) ? sendFile(res, join(ENGINE_DIR, name)) : send(res, 404, "not found");
    }
    if (req.method === "GET" && path.startsWith("/cs16/")) {
      const file = inside(VENDOR_DIR, path.slice("/cs16/".length));
      return file ? sendFile(res, file) : send(res, 400, "bad path");
    }
    if (req.method === "GET" && path === "/data/index.json") {
      return send(res, 200, JSON.stringify(spikeIndex(url.searchParams.get("map") ?? "de_dust2")), "application/json");
    }
    if (req.method === "GET" && path.startsWith("/data/")) {
      const rel = path.slice("/data/".length);
      if (!GAMES.includes(rel.split("/")[0] ?? "")) return send(res, 404, "not found");
      const file = inside(GAME_DIR, rel);
      return file ? sendFile(res, file) : send(res, 400, "bad path");
    }
    if (req.method === "POST" && path.startsWith("/log/")) {
      const name = path.slice("/log/".length);
      if (!/^[a-z0-9_-]{1,64}$/i.test(name)) return send(res, 400, "bad name");
      const body = JSON.parse(await readBody(req, 5 * 1024 * 1024));
      mkdirSync(OUT_DIR, { recursive: true });
      writeFileSync(join(OUT_DIR, `${name}.json`), JSON.stringify(body, null, 2));
      return send(res, 200, "saved");
    }
    send(res, 404, "not found");
  } catch (e) {
    send(res, 500, e instanceof Error ? e.message : String(e));
  }
});

if (!existsSync(join(GAME_DIR, "cstrike", "liblist.gam"))) {
  console.error(`No Counter-Strike game folder at ${GAME_DIR}. Set GAME_DATA_DIR.`);
  process.exit(1);
}
if (!existsSync(VENDOR_DIR)) {
  console.error("Counter-Strike client files missing. Run: npm run vendor -w @outpost/dev-content");
  process.exit(1);
}
server.listen(PORT, HOST, () => console.log(`dev-content on http://${HOST}:${PORT} (game folder ${GAME_DIR})`));
