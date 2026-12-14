// The map pictures the play page shows on its loading screen: the same files frag16.com serves, copied into the
// page's own folder so the page works on a network without the internet.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { MAP_PICTURES, type MapPictureManifest } from "@frag16/protocol/maps";

/** Copies every file the manifest names from `from` into `to`, and returns how many. Throws if one is missing. */
export function copyMapPictures(from: string, to: string, pictures: MapPictureManifest = MAP_PICTURES): number {
  const files = Object.values(pictures).flatMap((sizes) => Object.values(sizes));
  const missing = files.filter((file) => !existsSync(join(from, file)));
  if (missing.length) throw new Error(`Map pictures missing from ${from}: ${missing.join(", ")}`);
  mkdirSync(to, { recursive: true });
  for (const file of files) copyFileSync(join(from, file), join(to, file));
  return files.length;
}
