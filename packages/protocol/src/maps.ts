// Map pictures: which maps have one, and its file at each size. frag16.com's server list (apps/site) and the game's
// loading screen (apps/web, and the play page Frag16 Server serves) read this one manifest; each app serves the
// files from a folder of its own and passes that folder as `base`. No pictures ship yet: which pictures of maps may
// be shown is the owner's call (design/server-list-modes.html). Imported as `@frag16/protocol/maps`, apart from the
// package's index, so pages can use it without bundling Zod.

/** The sizes a map picture comes in, in image pixels. */
export const MAP_PICTURE_SIZES = {
  /** The server list's 48 × 30 thumbnail, at twice the pixels. */
  thumb: { width: 96, height: 60 },
  /** Full-bleed behind the map's name on the loading screen. */
  backdrop: { width: 1280, height: 800 },
} as const;

export type MapPictureSize = keyof typeof MAP_PICTURE_SIZES;

/**
 * A map's picture, one file per size, named relative to the app's pictures folder ("de_dust2.thumb.webp"). The
 * files are cached for long, so a changed picture gets a new file name.
 */
export type MapPictureFiles = Readonly<Record<MapPictureSize, string>>;

/** Map name, in lower case, to its picture files. */
export type MapPictureManifest = Readonly<Record<string, MapPictureFiles>>;

export const MAP_PICTURES: MapPictureManifest = {};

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
