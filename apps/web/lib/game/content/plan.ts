// Pure planning for a join: which files each loading stage needs, which are already on this device,
// and how far along the whole load is. No browser APIs, so it is unit tested.
import {
  type ContentFile,
  type ContentManifest,
  contentUrl,
  type EngineModuleName,
  engineModules,
} from "@frag16/protocol";

/** The loading stages shown on the loading screen, in order. */
export const stages = ["engine", "files", "map", "connect"] as const;
export type Stage = (typeof stages)[number];

export type Item = {
  /** Where the bytes go: an engine module, or a path in the engine's file system. */
  target: { kind: "module"; name: EngineModuleName } | { kind: "file"; path: string };
  stage: Exclude<Stage, "connect">;
  sha256: string;
  size: number;
  /** Relative to `base`, or to the content base URL without one. */
  url: string;
  /** Where `url` is, when it isn't the content host: the page's own build (Builds). */
  base?: string;
  cached: boolean;
};

export type Plan = { items: Item[]; bytes: Record<Exclude<Stage, "connect">, { total: number; toFetch: number }> };

/**
 * The engine modules and the packs that ship with them, from the page's own build instead of the content host. The
 * page's script runs the engine, so the two must come from one build, whichever host serves the game's files: the web
 * play page on frag16.com serves its own, and a server's host may run another release. `base` holds them laid out as
 * the content protocol's engine/ and files/, so each URL is the one the content host would give, under `base`.
 */
export type Builds = {
  base: string;
  engine: ContentManifest["engine"];
  /** The packs, by the game path the engine loads them from (valve/extras.pk3, cstrike/extras.pk3). */
  files: readonly ContentFile[];
};

/** Files that differ per map: the map itself, its sky, overview, and its trimmed texture WADs. */
export function isMapFile(path: string): boolean {
  const rel = path.slice(path.indexOf("/") + 1).toLowerCase();
  return (
    rel.startsWith("maps/") ||
    rel.startsWith("gfx/env/") ||
    rel.startsWith("overviews/") ||
    (rel.endsWith(".wad") && !rel.includes("/"))
  );
}

/** The plan for joining with `manifest`, the engine and its packs from `builds` where the page has its own. */
export function planJoin(manifest: ContentManifest, cachedHashes: ReadonlySet<string>, builds?: Builds): Plan {
  const items: Item[] = [];
  const from = builds ? { base: builds.base } : {};
  for (const name of engineModules) {
    const m = (builds?.engine ?? manifest.engine)[name];
    items.push({
      target: { kind: "module", name },
      stage: "engine",
      sha256: m.sha256,
      size: m.size,
      url: contentUrl.engine(name, m.sha256),
      ...from,
      cached: cachedHashes.has(m.sha256),
    });
  }
  const file = (f: ContentFile, stage: Item["stage"], url: string): Item => ({
    target: { kind: "file", path: f.path },
    stage,
    sha256: f.sha256,
    size: f.size,
    url,
    cached: cachedHashes.has(f.sha256),
  });
  // A pack the build has takes the place of the content host's at the same path.
  const built = new Set(builds?.files.map((f) => f.path.toLowerCase()));
  for (const f of manifest.files) {
    if (!built.has(f.path.toLowerCase())) items.push(file(f, isMapFile(f.path) ? "map" : "files", contentUrl.file(f)));
  }
  for (const f of builds?.files ?? []) items.push({ ...file(f, "files", contentUrl.file(f)), ...from });
  // The server's own files come with the map: they change with the server, not with the game.
  for (const f of manifest.custom) items.push(file(f, "map", contentUrl.custom(f)));

  const bytes = { engine: { total: 0, toFetch: 0 }, files: { total: 0, toFetch: 0 }, map: { total: 0, toFetch: 0 } };
  for (const item of items) {
    bytes[item.stage].total += item.size;
    if (!item.cached) bytes[item.stage].toFetch += item.size;
  }
  // Within a stage, start the biggest downloads first so one large file doesn't finish last on its own.
  items.sort(
    (a, b) =>
      stages.indexOf(a.stage) - stages.indexOf(b.stage) || Number(a.cached) - Number(b.cached) || b.size - a.size,
  );
  return { items, bytes };
}

/**
 * The files of a plan that an engine already running doesn't have, by path and fingerprint: what it needs for a new
 * map when it holds another's (a map's trimmed WADs keep their names). `written` maps each path it has to the SHA-256
 * written there. Engine modules are left out: the engine has started.
 */
export function missingFiles(items: readonly Item[], written: ReadonlyMap<string, string>): Item[] {
  return items.filter((item) => item.target.kind === "file" && written.get(item.target.path) !== item.sha256);
}

/** Width of each stage on the segmented bar (design C: engine 1, game files 3, map 1, connect 1). */
export const stageWeights: Record<Stage, number> = { engine: 1, files: 3, map: 1, connect: 1 };

/** The loading screen's stages can run in parallel, so count the actual filled segments. */
export function progressPercent(progress: Record<Stage, number>): number {
  const total = stages.reduce((n, s) => n + stageWeights[s], 0);
  const loaded = stages.reduce((n, s) => n + stageWeights[s] * progress[s], 0);
  return Math.floor((100 * loaded) / total);
}

/** Overall progress from 0 to 1, given the current stage and how far along it is. */
export function overall(stage: Stage, fraction: number): number {
  const total = stages.reduce((n, s) => n + stageWeights[s], 0);
  let done = 0;
  for (const s of stages) {
    if (s === stage) return (done + stageWeights[s] * Math.min(1, Math.max(0, fraction))) / total;
    done += stageWeights[s];
  }
  return 1;
}

export const megabytes = (bytes: number): string => (bytes / 1048576).toFixed(bytes < 10 * 1048576 ? 1 : 0);
