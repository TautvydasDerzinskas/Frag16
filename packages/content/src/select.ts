// Which game files a browser needs to play one map. Pure: works on a file index, so it runs without a disk.

/** WADs every map loads whole (HUD, decals, fonts, sprays); texture WADs are trimmed to the map's textures. */
export const FULL_WADS = new Set([
  "decals.wad",
  "cached.wad",
  "gfx.wad",
  "fonts.wad",
  "spraypaint.wad",
  "tempdecal.wad",
]);

/** Game-relative lookups resolve in the mod first, then in the base game, as the engine does. */
const GAMES = ["cstrike", "valve"] as const;

/** A file in the game data: its real path and size. `extra` marks an add-on's file (a map pack's), not the game's. */
export type IndexedFile = { path: string; size: number; extra?: boolean };

export type FileIndex = {
  /** Every file in the game data, by lower-case path (`cstrike/sound/x.wav`). */
  files: Map<string, IndexedFile>;
};

export type MapContext = {
  map: string;
  wads: string[];
  sky: string | null;
  textures: string[];
  /** Paths named by the map's entities, relative to the game (`models/x.mdl`, `sound/x.wav`). */
  entityResources: string[];
  /** Whether the map has hostages or a VIP, whose models the server precaches. */
  hostages: boolean;
  vip: boolean;
  /** Lines of maps/<map>.res (custom resources), if the map has one. */
  resFile?: string[];
  /** Lines of maps/<map>_detail.txt, if the map has one. */
  detailFile?: string[];
  /** Lines of overviews/<map>.txt, the spectator's map overview, if the map has one. */
  overviewFile?: string[];
};

export type Selection = {
  /** Real paths to ship as they are. */
  files: string[];
  /** Texture WADs to ship trimmed to these textures. */
  trim: { path: string; textures: string[] }[];
};

/** The files by lower-case path. A later file takes an earlier one's path, as an add-on's file the game's. */
export function indexFiles(list: Iterable<IndexedFile>): FileIndex {
  const files = new Map<string, IndexedFile>();
  for (const f of list) files.set(f.path.toLowerCase(), f);
  return { files };
}

/** The real path of a game-relative file, looked up in cstrike/ then valve/. */
export function resolve(index: FileIndex, relative: string): string | undefined {
  const rel = relative.replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase();
  if (rel.split("/").includes("..")) return undefined;
  for (const game of GAMES) {
    const hit = index.files.get(`${game}/${rel}`);
    if (hit) return hit.path;
  }
  return undefined;
}

/**
 * The file a model keeps its textures in, game-relative, when they aren't inside it: the engine opens `<name>T.mdl` with
 * `<name>.mdl` (the hostages' `models/scientist.mdl` keeps all 31 of its textures in `scientistT.mdl`). Undefined for
 * anything but a model.
 */
export const modelTextureFile = (relative: string): string | undefined =>
  /\.mdl$/i.test(relative) ? relative.replace(/\.mdl$/i, "T.mdl") : undefined;

/**
 * The pictures an overview file (overviews/<map>.txt) names, one per layer, game-relative: `IMAGE "overviews/x.tga"`.
 * The game loads these, whatever their type, and no other picture for the overview.
 */
export function overviewImages(lines: readonly string[]): string[] {
  // The game reads the file as tokens, so a layer may sit on one line: `layer { image overviews/x.bmp }`.
  const text = lines.map((line) => line.replace(/\/\/.*$/, "")).join("\n");
  return Array.from(text.matchAll(/(?:^|[\s{}])image\s+(?:"([^"]*)"|([^\s{}"]+))/gi), (m) => m[1] ?? m[2] ?? "").filter(
    Boolean,
  );
}

/** `relative` without its game folder (`valve/models/x.mdl` is `models/x.mdl`). */
const gameRelative = (path: string): string => path.slice(path.indexOf("/") + 1);

/**
 * The files for `context.map`: the shared base list (what a client opens in any match), all Counter-Strike sounds
 * (radio and weapon sounds load on demand) but an add-on's, the map itself with its sky, overview, detail and custom resources,
 * whatever its entities name, and its texture WADs, to be trimmed.
 */
export function selectMapFiles(index: FileIndex, context: MapContext, base: readonly string[]): Selection {
  const files = new Set<string>();
  const add = (path: string | undefined) => {
    if (path) files.add(path);
  };
  const map = context.map.toLowerCase();

  for (const path of base) add(index.files.get(path.toLowerCase())?.path);
  // An add-on's sounds go only with a map that names them, below.
  for (const [key, f] of index.files) if (key.startsWith("cstrike/sound/") && !f.extra) add(f.path);

  // maps/<map>.txt is the map's briefing, which the server sends with the map.
  for (const ext of ["bsp", "res", "txt"]) add(resolve(index, `maps/${map}.${ext}`));
  add(resolve(index, `maps/${map}_detail.txt`));
  add(resolve(index, `overviews/${map}.txt`));
  for (const image of overviewImages(context.overviewFile ?? [])) add(resolve(index, image));
  if (context.sky) {
    for (const side of ["up", "dn", "lf", "rt", "ft", "bk"]) {
      for (const ext of ["tga", "bmp"]) add(resolve(index, `gfx/env/${context.sky}${side}.${ext}`));
    }
  }
  for (const line of context.resFile ?? []) {
    const rel = line.replace(/\/\/.*$/, "").trim();
    if (rel) add(resolve(index, rel));
  }
  for (const line of context.detailFile ?? []) {
    const detail = line.trim().split(/\s+/)[1];
    if (detail) add(resolve(index, `gfx/${detail}.tga`));
  }
  for (const rel of context.entityResources) add(resolve(index, rel));
  if (context.hostages) add(resolve(index, "models/scientist.mdl"));
  if (context.vip) add(resolve(index, "models/player/vip/vip.mdl"));
  // Without its texture file a model draws without skins. Collected first, as adding while iterating would revisit.
  const textureFiles = Array.from(files, (path) => modelTextureFile(gameRelative(path)));
  for (const textures of textureFiles) if (textures) add(resolve(index, textures));

  for (const game of GAMES) {
    for (const wad of FULL_WADS) add(index.files.get(`${game}/${wad}`)?.path);
  }
  const trim: Selection["trim"] = [];
  for (const wad of context.wads) {
    const path = resolve(index, wad);
    if (!path) continue;
    if (FULL_WADS.has(wad.toLowerCase())) files.add(path);
    else trim.push({ path, textures: context.textures });
  }
  for (const t of trim) files.delete(t.path);
  return { files: [...files].sort(), trim };
}

/**
 * Turns an engine file-open log into base-list entries: game files any match opens, without map-specific files
 * (maps, skies, WADs, overviews), engine caches and sounds (all Counter-Strike sounds are shipped anyway).
 */
export function baseListFromLog(opened: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of opened) {
    const path = raw.replace(/^\/rodir\//, "");
    if (!/^(valve|cstrike)\/[^/]/.test(path)) continue;
    const rel = path.slice(path.indexOf("/") + 1).toLowerCase();
    // Engine caches and ids (.fontcache, .xash_id) are hidden; the engine writes them itself.
    if (rel.split("/").some((part) => part.startsWith("."))) continue;
    if (/^(maps|overviews|media|logs|downloads|save)\//.test(rel) || rel.startsWith("gfx/env/")) continue;
    if (
      path.startsWith("cstrike/sound/") ||
      rel.endsWith(".wad") ||
      rel.endsWith(".pk3") ||
      rel.endsWith(".log") ||
      !rel.includes(".")
    )
      continue;
    out.add(path);
  }
  return [...out].sort();
}

/**
 * Resolves files a server's plugins precache (game-relative, as in Frag16 Server's plugin catalog) in the game data:
 * cstrike/ first, then valve/. What isn't there is the server's own (returned in `missing`), and may not exist at all:
 * a model's texture file (modelTextureFile) is asked for with every model, as the engine asks for it, though most
 * models keep their textures inside.
 */
export function resolvePrecache(index: FileIndex, paths: readonly string[]): { files: string[]; missing: string[] } {
  const files: string[] = [];
  const missing: string[] = [];
  const asked = new Set<string>();
  const ask = (rel: string, optional: boolean) => {
    if (asked.has(rel.toLowerCase())) return;
    asked.add(rel.toLowerCase());
    const path = resolve(index, rel);
    if (path) files.push(path);
    else if (!optional || !resolve(index, rel.replace(/T\.mdl$/, ".mdl"))) missing.push(rel);
  };
  for (const rel of paths) {
    ask(rel, false);
    const textures = modelTextureFile(rel);
    if (textures) ask(textures, true);
  }
  return { files, missing };
}
