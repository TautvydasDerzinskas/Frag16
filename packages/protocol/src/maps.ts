// Map pictures: which maps have one, and its file at each size. frag16.com's server list (apps/site) and the game's
// loading screen (apps/web, on the play page Frag16 Server serves) read this one manifest; each app serves the files
// from a folder of its own and passes that folder as `base`. The pictures are our own renders of the stock maps
// (tools/map-pictures), in apps/site/public/maps. Imported as `@frag16/protocol/maps`, apart from the package's
// index, so pages can use it without bundling Zod.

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

/** The maps Counter-Strike 1.6 comes with, each of which has a picture. */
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

export const MAP_PICTURES: MapPictureManifest = Object.fromEntries(
  STOCK_MAPS.map((map) => [map, { thumb: `${map}.thumb.jpg`, backdrop: `${map}.backdrop.jpg` }]),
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
