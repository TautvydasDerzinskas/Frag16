// War3FT's race portraits (war3ft.net's "Choose Your Race" pictures), for the HUD's War3FT panel and the race picker
// (design/war3-shop-races.html). They live with the map pictures (apps/site/public/maps), so each page serves them
// from the same folder it serves those from. Each comes with where its face is, for the HUD's round crop, and how far
// down the film strip's tall slice should start. Pure: no imports, so the play page's build reads the file list.

export type Portrait = {
  /** File name in the pictures folder. */
  file: string;
  /** The face's middle, as fractions of the picture's width and height. */
  face: { x: number; y: number };
  /** How wide the face is, as a fraction of the picture's width: the round crop fills 80% of itself with it. */
  faceWidth: number;
  /** Brightness for a dark picture, so it reads on the dark glass; 1 leaves it be. */
  lift: number;
};

const portrait = (slug: string, x: number, y: number, faceWidth: number, lift = 1): Portrait => ({
  file: `war3-race.${slug}.webp`,
  face: { x, y },
  faceWidth,
  lift,
});

/** By race id (1–9); none for "no race". */
export const PORTRAITS: Readonly<Record<number, Portrait>> = {
  1: portrait("undead", 0.5, 0.24, 0.28),
  2: portrait("human", 0.45, 0.21, 0.16),
  3: portrait("orc", 0.52, 0.21, 0.3),
  4: portrait("night-elf", 0.46, 0.25, 0.22),
  5: portrait("blood-mage", 0.485, 0.205, 0.2),
  6: portrait("shadow-hunter", 0.46, 0.31, 0.24, 1.7),
  7: portrait("warden", 0.48, 0.23, 0.2),
  8: portrait("crypt-lord", 0.47, 0.31, 0.17),
  9: portrait("chameleon", 0.44, 0.19, 0.4),
};

/** Frozen Keep uses the same public pictures folder as the race picker. */
export const WAR3_FRAME = "war3-scoreboard.webp";

/** Every portrait's file, for the builds that copy the pictures folder (apps/play scripts/pictures.ts). */
export const PORTRAIT_FILES: readonly string[] = Object.values(PORTRAITS).map((p) => p.file);

/** The race's portrait under `pictures` (the folder the page serves the map pictures from), or none. */
export function portraitSrc(race: number, pictures: string | undefined): string | undefined {
  const found = PORTRAITS[race];
  return found && pictures !== undefined ? `${pictures.replace(/\/$/, "")}/${found.file}` : undefined;
}

/**
 * The round crop's placement, as CSS percentages: the picture `width` times as wide as the circle, and moved so the
 * face sits in its middle (translate's percentages are of the picture itself).
 */
export function faceCrop(race: number): { width: string; shift: string } | undefined {
  const found = PORTRAITS[race];
  if (!found) return undefined;
  const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
  return { width: pct(0.8 / found.faceWidth), shift: `${pct(-found.face.x)} ${pct(-found.face.y)}` };
}

/** Where a tall slice of the picture shows from (object-position): the face, a little below the slice's top. */
export function slicePosition(race: number): string {
  const found = PORTRAITS[race];
  if (!found) return "50% 0%";
  const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
  return `${pct(found.face.x)} ${pct(Math.max(0, found.face.y - 0.12))}`;
}
