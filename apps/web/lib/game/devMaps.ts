// The dev pages' map pictures (the loading screen's and the radar's) and War3FT's race portraits: app/dev/maps serves
// them from frag16.com's folder, apps/site/public/maps, as Frag16 Server's play page serves its copies (apps/play
// scripts/pictures.ts).

/** Where the dev pages serve the map pictures from. */
export const DEV_MAPS = "/dev/maps";

const TYPES: Readonly<Record<string, string>> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** The content type of a map picture's file name, or none for a name that isn't one (a path, another type). */
export function devMapFileType(file: string): string | undefined {
  const extension = /^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.(jpg|png|webp)$/i.exec(file)?.[1];
  return extension === undefined ? undefined : TYPES[extension.toLowerCase()];
}
