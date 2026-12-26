// The maps Frag16 knows, and their pictures: the stock maps and Frag16's map pack, with the game modes that offer each
// one, and each map's picture file at each size. Frag16 Server's map lists (apps/server/src/games/cs16/maps.ts) are made
// from these lists, and frag16.com's server list (apps/site) and the game's loading screen (apps/web, on the play page
// Frag16 Server serves) read the picture manifest; each app serves the pictures from a folder of its own and passes
// that folder as `base`. The pictures are our own renders of the maps (tools/map-pictures), in apps/site/public/maps.
// Imported as `@frag16/protocol/maps`, apart from the package's index, so pages can use it without bundling Zod, and
// by path from Frag16 Server, which has its own packages: so this file imports nothing.

/** The sizes a map picture comes in, in image pixels. */
export const MAP_PICTURE_SIZES = {
  /** The server list's 48 × 30 thumbnail, at twice the pixels. */
  thumb: { width: 96, height: 60 },
  /** Full-bleed behind the map's name on the loading screen. */
  backdrop: { width: 1280, height: 800 },
} as const;

export type MapPictureSize = keyof typeof MAP_PICTURE_SIZES;

/**
 * A map's picture, one file per size, named relative to the app's pictures folder ("de_dust2.thumb.jpg"). Browsers
 * may keep the files, so a picture that changes gets a new file name.
 */
export type MapPictureFiles = Readonly<Record<MapPictureSize, string>>;

/** Map name, in lower case, to its picture files. */
export type MapPictureManifest = Readonly<Record<string, MapPictureFiles>>;

/** The maps Counter-Strike 1.6 comes with. */
export const STOCK_MAPS = [
  "as_oilrig",
  "cs_747",
  "cs_assault",
  "cs_backalley",
  "cs_estate",
  "cs_havana",
  "cs_italy",
  "cs_militia",
  "cs_office",
  "cs_siege",
  "de_airstrip",
  "de_aztec",
  "de_cbble",
  "de_chateau",
  "de_dust",
  "de_dust2",
  "de_inferno",
  "de_nuke",
  "de_piranesi",
  "de_prodigy",
  "de_storm",
  "de_survivor",
  "de_torn",
  "de_train",
  "de_vertigo",
] as const;

/**
 * The maps Frag16's map pack adds for every game mode (github.com/TautvydasDerzinskas/frag16-maps): community maps
 * servers can play beside the stock ones. Frag16 Server ships the pack in its desktop apps and its Docker image.
 */
export const PACK_MAPS = [
  "aim_map",
  "awp_india",
  "cs_mansion",
  "cs_rio",
  "de_alexandra",
  "de_alps",
  "de_ancient",
  "de_aztec_go",
  "de_cpl_fire",
  "de_cpl_mill",
  "de_dust2_2x2",
  "de_dust2_extra",
  "de_dust2_xmas",
  "de_mirage",
  "de_westwood",
  "ffa_mongs",
  "fy_iceworld",
  "fy_pool_day",
  "fy_snow",
  "cs_swetofor",
  "de_overpass",
  "csgo_mirage",
  "cs_deathmatch",
  "de_pripyat",
] as const;

/** The game modes whose own maps the pack has: their ids in GAME_MODES (registry.ts). */
export type MapPackMode = "zombie" | "gungame";

/**
 * The pack's maps for one game mode, by that mode, which servers running it list first. Those named for the mode
 * (Zombie Plague's zm_ maps, GunGame's gg_ maps) are made for it, and only its servers offer them; the rest are
 * PACK_MAPS, which every server offers, that suit the mode too.
 */
export const MODE_MAPS: Readonly<Record<MapPackMode, readonly string[]>> = {
  zombie: ["zm_dust2", "zm_gorod_new", "zm_kievpass", "de_pripyat"],
  gungame: ["gg_bikini", "gg_adrenalin", "gg_dust", "gg_simpsons", "cs_deathmatch", "de_dust2_xmas"],
};

/** Every map in the pack, once: the maps for every mode, then those only one mode offers. */
export const ALL_PACK_MAPS: readonly string[] = [...new Set([...PACK_MAPS, ...Object.values(MODE_MAPS).flat()])];

/**
 * The maps a server running `mode` (an id in GAME_MODES) offers, each once: the mode's own maps first, then `stock`
 * (the stock maps, in the order the app lists them) and the pack's maps for every mode. The maps only another mode
 * offers never show.
 */
export function mapsForMode(mode: string, stock: readonly string[] = STOCK_MAPS): string[] {
  const own = Object.hasOwn(MODE_MAPS, mode) ? MODE_MAPS[mode as MapPackMode] : [];
  return [...own, ...[...stock, ...PACK_MAPS].filter((map) => !own.includes(map))];
}

export const MAP_PICTURES: MapPictureManifest = Object.fromEntries(
  [...STOCK_MAPS, ...ALL_PACK_MAPS].map((map) => [map, { thumb: `${map}.thumb.jpg`, backdrop: `${map}.backdrop.jpg` }]),
);

export type MapPicture = {
  src: string;
  width: number;
  height: number;
};

/**
 * A map's picture at one size, under `base` (the folder the app serves the files from, such as "/maps"), if the map
 * has one. Servers report the map's file name, in any case.
 */
export function mapPicture(
  map: string,
  size: MapPictureSize,
  base: string,
  pictures: MapPictureManifest = MAP_PICTURES,
): MapPicture | undefined {
  const key = map.toLowerCase();
  if (!Object.hasOwn(pictures, key)) return undefined;
  const file = pictures[key]?.[size];
  if (!file) return undefined;
  return { src: `${base.replace(/\/+$/, "")}/${file}`, ...MAP_PICTURE_SIZES[size] };
}
