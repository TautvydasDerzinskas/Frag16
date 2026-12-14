// Radar pictures: each map seen straight down with north up, which the game's radar (apps/web overlay/Radar.tsx) moves
// and turns under its marks, and where each lies in its map. They are our own renders (tools/map-pictures, npm run
// map-radar), kept beside the map pictures in apps/site/public/maps; the play page copies them into its own folder.
// Imported as `@frag16/protocol/radar`, apart from the package's index, so pages can use it without bundling Zod.
import { RADAR_PLACEMENTS } from "./radarPlacements";

export { RADAR_PLACEMENTS };

/**
 * Where a radar picture lies in its map: the map units of its top left corner (x east, y north), how many map units
 * each pixel covers, and its size in pixels. North is up, so a pixel further right is further east, and further down
 * further south.
 */
export type RadarPlacement = {
  left: number;
  top: number;
  unitsPerPixel: number;
  width: number;
  height: number;
};

/** Map name, in lower case, to where its radar picture lies. */
export type RadarManifest = Readonly<Record<string, RadarPlacement>>;

/**
 * A map's radar picture, ready to show: its colours (a JPEG, which keeps it small) and its mask (a PNG whose alpha is
 * where the map is: everything else shows through), and where it lies.
 */
export type RadarPicture = RadarPlacement & { src: string; mask: string };

/** A map's radar files, named relative to the app's pictures folder. */
export function radarFiles(map: string): { picture: string; mask: string } {
  return { picture: `${map}.radar.jpg`, mask: `${map}.radar-mask.png` };
}

/** A map's radar picture under `base` (the folder the app serves the pictures from), if the map has one. */
export function radarPicture(
  map: string,
  base: string,
  placements: RadarManifest = RADAR_PLACEMENTS,
): RadarPicture | undefined {
  const key = map.toLowerCase();
  if (!Object.hasOwn(placements, key)) return undefined;
  const placement = placements[key];
  if (!placement) return undefined;
  const folder = base.replace(/\/+$/, "");
  const files = radarFiles(key);
  return { ...placement, src: `${folder}/${files.picture}`, mask: `${folder}/${files.mask}` };
}

/** Where a point of the map (x east, y north, in map units) is on its radar picture, in the picture's pixels. */
export function radarPixel(placement: RadarPlacement, x: number, y: number): { u: number; v: number } {
  return { u: (x - placement.left) / placement.unitsPerPixel, v: (placement.top - y) / placement.unitsPerPixel };
}
