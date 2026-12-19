// Picture and mouse settings of the play setup (design/picture-settings.html, option A): brightness, gamma, the frame
// rate and mouse sensitivity. They are taste, not speed against looks, so a graphics preset leaves them as they are. Each is
// one of the engine's own settings, set at every join, and none costs anything per frame. Pure, so it is unit tested.
import { z } from "zod";

/** A range a slider offers: its ends, its step, and where it starts. */
export type Range = { readonly min: number; readonly max: number; readonly step: number; readonly start: number };

/**
 * The engine's `brightness`, 0 to 1. As in Half-Life's formula, a value above 1 gives the same light curve as 1, so
 * the slider stops there (it used to run to 2, and its top half did nothing). It rebuilds the lightmaps once when it
 * changes. It starts at the brightest. Saved values above 1 read back as 1. This follows Half-Life's formula: the
 * engine's own source wasn't available to check.
 */
export const BRIGHTNESS: Range = { min: 0, max: 1, step: 0.05, start: 1 };

/**
 * The engine's `gamma` (the "Gamma" slider of FWGS's own menu), 1.8 to 3: higher is brighter, and it lifts the dark and
 * middle tones that `brightness` can't. It starts at the brightest, as the maps feel too dark otherwise.
 */
export const GAMMA: Range = { min: 1.8, max: 3, step: 0.1, start: 3 };

/** cs16-client's `sensitivity`: how far the view turns for a move of the mouse. Half-Life starts it at 3. */
export const SENSITIVITY: Range = { min: 0.5, max: 10, step: 0.1, start: 3 };

/**
 * "screen" draws a frame at each refresh of the screen (`gl_vsync 1`: Emscripten's main loop runs on
 * `requestAnimationFrame`). "unlimited" draws as fast as the computer can (`gl_vsync 0`, see engine/loop.ts),
 * up to the engine's 200 a second for online play: newer frames reach the screen, but they come unevenly and the
 * computer runs hotter.
 */
export const FRAME_RATES = ["screen", "unlimited"] as const;
export type FrameRate = (typeof FRAME_RATES)[number];

/** A value of `range` on one of its steps, as a slider sets it. */
export const stepped = (range: Range) =>
  z
    .number()
    .min(range.min)
    .max(range.max)
    .refine((v) => Math.abs(Math.round((v - range.min) / range.step) * range.step + range.min - v) < 1e-9);

export const Brightness = stepped(BRIGHTNESS);
export const Gamma = stepped(GAMMA);
export const Sensitivity = stepped(SENSITIVITY);

export const Picture = z.object({
  // Saved values snap into the range (an old brightness of 2 reads back as 1) instead of dropping the profile's picture.
  brightness: z.number().transform((v) => snap(BRIGHTNESS, v)),
  // Profiles saved before gamma existed get the brightest.
  gamma: Gamma.catch(GAMMA.start),
  frameRate: z.enum(FRAME_RATES),
});
export type Picture = z.infer<typeof Picture>;

/** Where a new profile starts: the brightest, and frames as fast as the computer draws them, for the newest view. */
export const DEFAULT_PICTURE: Picture = { brightness: BRIGHTNESS.start, gamma: GAMMA.start, frameRate: "unlimited" };

/** `value` moved onto the nearest step of `range`, inside it, without the float noise steps add up to. */
export function snap(range: Range, value: number): number {
  if (!Number.isFinite(value)) return range.start;
  const steps = Math.round((Math.min(range.max, Math.max(range.min, value)) - range.min) / range.step);
  return Number((range.min + steps * range.step).toFixed(6));
}

/** How a slider shows the value: sensitivity with one decimal, as the game's options do; brightness as it is. */
export const showSensitivity = (value: number) => value.toFixed(1);
export const showBrightness = (value: number) => String(snap(BRIGHTNESS, value));

export const showGamma = (value: number) => snap(GAMMA, value).toFixed(1);

/** The commands that change the picture's light, which also work in a running game. */
export function liveCommands(p: Pick<Picture, "brightness" | "gamma">): string[] {
  return [`brightness ${snap(BRIGHTNESS, p.brightness)}`, `gamma ${showGamma(p.gamma)}`];
}

export function pictureCommands(p: Picture): string[] {
  return [
    ...liveCommands(p),
    // fps_max 0 is the engine's highest online rate. sleeptime 0 skips a tick that comes too soon instead of sleeping
    // in it: the page's main thread can't sleep, so Emscripten's nanosleep spins.
    ...(p.frameRate === "unlimited" ? ["gl_vsync 0", "fps_max 0", "sleeptime 0"] : ["gl_vsync 1"]),
  ];
}

export function mouseCommands(sensitivity: number): string[] {
  return [`sensitivity ${showSensitivity(snap(SENSITIVITY, sensitivity))}`];
}
