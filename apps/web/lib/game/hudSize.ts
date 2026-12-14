// How big the HUDs draw for the size of the game picture: ours (components/game/overlay) and the game's own, through
// hud_scale (engine/startup.ts), by one number, so both keep their size against the picture from a laptop window to a
// 4K screen (design/hud-scale-alive.html). It works as the engine's hud_scale does: the HUD is laid out for a picture
// of HUD_BASE, the size it was designed at, and drawn that much bigger. Pure, so it is unit tested.

/** The picture, in CSS pixels, our HUD is drawn for at size 1: the design pages', the HUD preview's and 720p. */
export const HUD_BASE = { width: 1280, height: 720 } as const;
/**
 * Never smaller than as designed, so a phone or a small window keeps text it can read (the smallest is 9px); never
 * more than three times, the size that fills a 4K screen as 720p is filled.
 */
export const HUD_SIZE_RANGE = { min: 1, max: 3 } as const;

/**
 * How many times its designed size the HUD draws at on a picture `width` by `height` CSS pixels: as much as fits
 * HUD_BASE into the picture, so an ultrawide grows by its height and a 4:3 screen by its width, within HUD_SIZE_RANGE.
 * Two decimals, rounded down, as the engine's hud_scale takes them; a picture of no size gets 1.
 */
export function hudSize({ width, height }: { width: number; height: number }): number {
  const fit = Math.min(width / HUD_BASE.width, height / HUD_BASE.height);
  if (!Number.isFinite(fit) || fit <= 0) return HUD_SIZE_RANGE.min;
  const steps = Math.floor(fit * 100 + 1e-9) / 100;
  return Math.min(HUD_SIZE_RANGE.max, Math.max(HUD_SIZE_RANGE.min, steps));
}

/**
 * A length of `n` of the HUD's designed pixels, for sizes set from code: CSS that grows with the HUD as the
 * stylesheets' hud(n) does, through the overlay's --hud-px (to a tenth of a pixel, as the radar's marks move).
 */
export function hudLength(n: number): string {
  return `calc(${Number.isFinite(n) ? Math.round(n * 10) / 10 : 0} * var(--hud-px, 1px))`;
}
