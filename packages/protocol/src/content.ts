import { z } from "zod";

/** A map's name, as a server sends it: letters, digits, `_`, `-` and `.`, at most 32. */
export const MapName = z.string().regex(/^[A-Za-z0-9_\-.]{1,32}$/);

/**
 * A game file path under the engine's read-only root: `valve/...` or `cstrike/...`, forward slashes, no `..`,
 * no empty or hidden segments. The browser writes files only to paths that pass this check.
 */
export const GamePath = z
  .string()
  .max(160)
  .regex(/^(valve|cstrike)(\/[A-Za-z0-9_\-+!()][A-Za-z0-9_\-+!(). ]*)+$/)
  .refine((p) => !p.split("/").some((part) => part === "." || part === ".."), "path escapes the game folder");

export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const ContentFile = z.object({
  path: GamePath,
  size: z
    .int()
    .min(0)
    .max(512 * 1024 * 1024),
  sha256: Sha256,
});
export type ContentFile = z.infer<typeof ContentFile>;

/** An engine or client WebAssembly module from our own builds (not Valve's data). */
export const EngineModule = z.object({ size: z.int().min(1), sha256: Sha256 });
export type EngineModule = z.infer<typeof EngineModule>;

export const engineModules = ["xash", "filesystem", "render", "menu", "client", "server"] as const;
export type EngineModuleName = (typeof engineModules)[number];

/**
 * GET {content}/manifest.json?map=<map>: everything a browser needs to join a server on `map`.
 * Every entry names its content hash, so the browser keeps one copy per hash across servers and visits
 * and fetches a file only when its hash is new. Hosts serve it over the bridge; the dev content server
 * serves it over HTTP.
 */
export const ContentManifest = z.object({
  version: z.literal(1),
  map: MapName,
  /** The engine and Counter-Strike client modules. */
  engine: z.object(
    Object.fromEntries(engineModules.map((name) => [name, EngineModule])) as Record<
      EngineModuleName,
      typeof EngineModule
    >,
  ),
  /** Base game files for this map, from the shared game data (textures trimmed to what the map uses). */
  files: z.array(ContentFile).max(8000),
  /**
   * The server's own files (AMX Mod X sounds, custom models and sprites). Fetched and cached before connecting:
   * the engine's own downloader is slow (one small file every second or two) and once stalled on a large sound,
   * so it only fills gaps, such as stock files a plugin precaches that the manifest didn't list.
   */
  custom: z.array(ContentFile).max(4000).default([]),
});
export type ContentManifest = z.infer<typeof ContentManifest>;
/** A direct game host supplies only game data. The site supplies its own engine. */
export const GameManifest = ContentManifest.omit({ engine: true });
export type GameManifest = z.infer<typeof GameManifest>;

/** Where each kind of file is fetched from, relative to the content base URL. */
export const contentUrl = {
  engine: (name: EngineModuleName, sha256: string) => `engine/${name}.wasm?h=${sha256}`,
  file: (f: ContentFile) => `files/${f.path.split("/").map(encodeURIComponent).join("/")}?h=${f.sha256}`,
  custom: (f: ContentFile) => `custom/${f.path.split("/").map(encodeURIComponent).join("/")}?h=${f.sha256}`,
} as const;

/**
 * GET /servers/<gamePort>/frag16/files, on a Frag16 Server's shared TCP port while it's online: the files it adds to Valve's
 * game data and Frag16's map pack (plugins' sounds, models and sprites, its own maps), for Frag16's game client to
 * fetch before it joins. Each file downloads from the same port at its path (`/sound/…`), as the engine's own HTTP
 * download asks for it. apps/server/src/main/client-files.ts answers it.
 */
export const SERVER_FILES_PATH = "/frag16/files";

/** One of a server's own files: its path relative to cstrike/, which must make a GamePath under it. */
export const ServerFile = z.object({
  path: z
    .string()
    .max(152)
    .refine((p) => GamePath.safeParse(`cstrike/${p}`).success, "not a game path"),
  size: ContentFile.shape.size,
  sha256: Sha256,
});
export type ServerFile = z.infer<typeof ServerFile>;

export const ServerFiles = z.object({
  version: z.literal(1),
  /** The SHA-256 of the map pack's archive the server runs (frag16-maps), or null without one. */
  pack: Sha256.nullable(),
  /** A file whose name the client can't write is left out, and the engine's own download fetches it if it's needed. */
  files: z
    .array(z.unknown())
    .max(4000)
    .transform((entries) =>
      entries.flatMap((entry) => {
        const file = ServerFile.safeParse(entry);
        return file.success ? [file.data] : [];
      }),
    ),
});
export type ServerFiles = z.infer<typeof ServerFiles>;

/**
 * Game images the web client's own in-game screens show (buy menu guns and gear, team skins). They are stock game
 * files, so a manifest lists them with the other game files, for every map.
 */
export const screenImages = [
  "glock18",
  "usp45",
  "p228",
  "deserteagle",
  "elites",
  "fiveseven",
  "m3",
  "xm1014",
  "mac10",
  "tmp",
  "mp5",
  "ump45",
  "p90",
  "galil",
  "famas",
  "scout",
  "ak47",
  "m4a1",
  "sg552",
  "aug",
  "awp",
  "g3sg1",
  "sg550",
  "m249",
  "kevlar",
  "kevlar_helmet",
  "flashbang",
  "hegrenade",
  "smokegrenade",
  "nightvision",
  "defuser",
  "shield",
  "terror",
  "leet",
  "arctic",
  "guerilla",
  "urban",
  "gsg9",
  "sas",
  "gign",
].map((name) => `cstrike/gfx/vgui/${name}.tga`);
