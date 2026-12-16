// The map pictures the play page shows: the loading screen's and the radar's (@frag16/protocol/radar), the same files
// frag16.com keeps, copied into the page's own folder so the page works on a network without the internet. War3FT's
// race portraits live in the same folder (apps/web lib/game/match/war3Art.ts) and come along.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { MAP_PICTURES, type MapPictureManifest } from "@frag16/protocol/maps";
import { RADAR_PLACEMENTS, type RadarManifest, radarFiles } from "@frag16/protocol/radar";
import { PORTRAIT_FILES, WAR3_FRAME } from "../../web/lib/game/match/war3Art";

/**
 * Copies every file the manifests name from `from` into `to`, and returns how many. Throws if one is missing. A map's
 * radar picture is two files: its colours and its mask.
 */
export function copyMapPictures(
  from: string,
  to: string,
  pictures: MapPictureManifest = MAP_PICTURES,
  radars: RadarManifest = RADAR_PLACEMENTS,
  war3: readonly string[] = [...PORTRAIT_FILES, WAR3_FRAME],
): number {
  const files = [
    ...Object.values(pictures).flatMap((sizes) => Object.values(sizes)),
    ...Object.keys(radars).flatMap((map) => Object.values(radarFiles(map))),
    ...war3,
  ];
  const missing = files.filter((file) => !existsSync(join(from, file)));
  if (missing.length) throw new Error(`Map pictures missing from ${from}: ${missing.join(", ")}`);
  mkdirSync(to, { recursive: true });
  for (const file of files) copyFileSync(join(from, file), join(to, file));
  return files.length;
}
