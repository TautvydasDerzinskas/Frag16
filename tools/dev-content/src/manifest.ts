// Builds the content manifest (packages/protocol ContentManifest) for one map from the local game folder,
// the engine and client builds, and the dev game server's own files. Production hosts build the same
// manifest in Outpost and serve it over the bridge.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import {
  entityResources,
  externalTextures,
  indexFiles,
  readEntities,
  readMapInfo,
  resolve as resolveFile,
  resolvePrecache,
  selectMapFiles,
  trimWad,
  type FileIndex,
} from "@outpost/content";
import { ContentManifest, type ContentFile, type EngineModuleName, GamePath, screenImages } from "@outpost/protocol";
import { catalog } from "../../../apps/outpost/src/main/amxx.ts";
import { BASE_LIST, ENGINE_DIR, GAME_DIR, SERVER_DIR, VENDOR_DIR } from "./paths.js";

export const ENGINE_FILES: Record<EngineModuleName, string> = {
  xash: join(ENGINE_DIR, "xash.wasm"),
  filesystem: join(ENGINE_DIR, "filesystem_stdio.wasm"),
  render: join(ENGINE_DIR, "libref_webgl2.wasm"),
  menu: join(VENDOR_DIR, "cl_dlls", "menu_emscripten_wasm32.wasm"),
  client: join(VENDOR_DIR, "cl_dlls", "client_emscripten_wasm32.wasm"),
  server: join(VENDOR_DIR, "dlls", "cs_emscripten_wasm32.wasm"),
};

/** Packs that ship with our engine and client builds rather than with the game. */
const EXTRAS: Record<string, string> = {
  "valve/extras.pk3": join(ENGINE_DIR, "valve", "extras.pk3"),
  "cstrike/extras.pk3": join(VENDOR_DIR, "extras.pk3"),
};

/** Folders of the dev server's game directory that clients see; the rest (addons, dlls, configs) stays server-side. */
const CLIENT_DIRS = ["sound", "models", "sprites", "gfx", "maps", "overviews", "resource"];
/** File types a client loads; the engine's own temporary files (.ztmp) and anything else stay out. */
const CLIENT_TYPES = /\.(wav|mp3|mdl|spr|tga|bmp|wad|bsp|res|txt)$/i;

const hashes = new Map<string, { key: string; sha256: string }>();

function sha256File(file: string): string {
  const { size, mtimeMs } = statSync(file);
  const key = `${size}:${mtimeMs}`;
  const hit = hashes.get(file);
  if (hit?.key === key) return hit.sha256;
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  hashes.set(file, { key, sha256 });
  return sha256;
}

const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

function walk(root: string, dir: string, out: { path: string; size: number }[]): void {
  if (!existsSync(dir)) return;
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, d.name);
    if (d.isDirectory()) walk(root, full, out);
    else if (d.isFile()) out.push({ path: relative(root, full).split(sep).join("/"), size: statSync(full).size });
  }
}

let gameIndex: FileIndex | undefined;
function index(): FileIndex {
  if (!gameIndex) {
    const files: { path: string; size: number }[] = [];
    for (const game of ["valve", "cstrike"]) walk(GAME_DIR, join(GAME_DIR, game), files);
    gameIndex = indexFiles(files);
  }
  return gameIndex;
}

/** Trimmed texture WADs by content hash, kept in memory: a few MB per map. */
const trimmed = new Map<string, Uint8Array>();

export const trimmedWad = (sha256: string): Uint8Array | undefined => trimmed.get(sha256);

/** The game file behind a manifest path: an extras pack or a file in the game folder. */
export function gameFile(path: string): string | undefined {
  if (!GamePath.safeParse(path).success) return undefined;
  const real = index().files.get(path.toLowerCase())?.path;
  return EXTRAS[path] ?? (real ? join(GAME_DIR, real) : undefined);
}

/**
 * Files the dev server's AMX Mod X plugins make clients download, from Outpost's plugin catalog: listed in the
 * manifest, the game never falls back to its own downloader, which is slow and sometimes stalls for good.
 */
export function pluginPrecache(): string[] {
  const configs = join(SERVER_DIR, "addons", "amxmodx", "configs");
  const ini = join(configs, "plugins.ini");
  if (!existsSync(ini)) return [];
  const enabled = enabledPlugins(readFileSync(ini, "utf8"), readdirSync(configs));
  return catalog.filter((plugin) => enabled.has(plugin.id)).flatMap((plugin) => plugin.precache ?? []);
}

/**
 * Catalog IDs a server's AMX Mod X configs turn on: the plugins plugins.ini names, and modes Outpost installs with a
 * plugin list of their own, named plugins-<id>.ini (Zombie Plague).
 */
export function enabledPlugins(pluginsIni: string, configFiles: readonly string[]): Set<string> {
  const ids = pluginsIni.split(/\r?\n/).map((line) => line.trim().replace(/\.amxx$/i, ""));
  for (const file of configFiles) ids.push(/^plugins-(.+)\.ini$/i.exec(file)?.[1] ?? "");
  return new Set(ids.filter(Boolean));
}

/** The dev server's file behind a custom path, when it is one clients may see. */
export function serverFile(path: string): string | undefined {
  if (!GamePath.safeParse(path).success || !path.startsWith("cstrike/")) return undefined;
  const precached = pluginPrecache().includes(path.slice("cstrike/".length));
  if (!precached && (!CLIENT_DIRS.includes(path.split("/")[1] ?? "") || !CLIENT_TYPES.test(path))) return undefined;
  const file = join(SERVER_DIR, path.slice("cstrike/".length));
  return existsSync(file) && statSync(file).isFile() ? file : undefined;
}

function customFiles(): ContentFile[] {
  const files: { path: string; size: number }[] = [];
  for (const dir of CLIENT_DIRS) walk(SERVER_DIR, join(SERVER_DIR, dir), files);
  return files
    .map((f) => ({ path: `cstrike/${f.path}`, size: f.size }))
    .filter((f) => CLIENT_TYPES.test(f.path) && GamePath.safeParse(f.path).success)
    .map((f) => ({ ...f, sha256: sha256File(join(SERVER_DIR, f.path.slice("cstrike/".length))) }));
}

const lines = (file: string | undefined) =>
  file ? readFileSync(join(GAME_DIR, file), "latin1").split(/\r?\n/) : undefined;

export function buildManifest(map: string): ContentManifest {
  const idx = index();
  const bspPath = resolveFile(idx, `maps/${map}.bsp`);
  if (!/^[A-Za-z0-9_\-.]{1,32}$/.test(map) || !bspPath) throw new Error(`unknown map ${map}`);
  const bsp = readFileSync(join(GAME_DIR, bspPath));
  const info = readMapInfo(bsp);
  const classes = new Set(readEntities(bsp).map((e) => e.classname));
  const selection = selectMapFiles(
    idx,
    {
      map,
      ...info,
      textures: externalTextures(bsp),
      entityResources: entityResources(bsp),
      hostages: classes.has("hostage_entity"),
      vip: classes.has("func_vip_safetyzone"),
      resFile: lines(resolveFile(idx, `maps/${map}.res`)),
      detailFile: lines(resolveFile(idx, `maps/${map}_detail.txt`)),
    },
    [...BASE_LIST, ...screenImages],
  );

  const precache = resolvePrecache(idx, pluginPrecache());
  const gamePaths = [...new Set([...selection.files, ...precache.files])];
  const files: ContentFile[] = gamePaths.map((path) => {
    const file = join(GAME_DIR, path);
    return { path, size: statSync(file).size, sha256: sha256File(file) };
  });
  for (const { path, textures } of selection.trim) {
    const { data } = trimWad(readFileSync(join(GAME_DIR, path)), textures);
    const hash = sha256(data);
    trimmed.set(hash, data);
    files.push({ path, size: data.length, sha256: hash });
  }
  for (const [path, file] of Object.entries(EXTRAS))
    files.push({ path, size: statSync(file).size, sha256: sha256File(file) });

  const engine = Object.fromEntries(
    Object.entries(ENGINE_FILES).map(([name, file]) => [name, { size: statSync(file).size, sha256: sha256File(file) }]),
  );
  const custom = customFiles();
  for (const rel of precache.missing) {
    const path = `cstrike/${rel}`;
    const file = serverFile(path);
    if (file && !custom.some((f) => f.path === path))
      custom.push({ path, size: statSync(file).size, sha256: sha256File(file) });
  }
  return ContentManifest.parse({ version: 1, map, engine, files, custom });
}
