// The graphics settings of the play setup (design/play-setup.html, option A): the Recommended, Performance and Best
// graphics profiles, the resolution the engine draws at, and the console commands for the rest. Pure, so it is unit tested.
import { z } from "zod";

/** Heights the engine can draw at; "native" is every pixel the screen has. */
export const RESOLUTIONS = ["720", "1080", "1440", "native"] as const;
export const ANISOTROPY = [1, 4, 16] as const;
/** How many bullet holes and blood splats the engine keeps (r_decals); with 0 it keeps none, not even the map's own. */
export const DECALS = [0, 50, 300, 4096] as const;
/** How many seconds a body stays (cl_corpsestay); 600 outlasts any round. */
export const BODIES = [10, 60, 600] as const;
/**
 * Blood: as the server has it, or the player's own On or Off. Frag16 Server's blood plugin reads the choice from the
 * userinfo key _blood and sends blood only to the players who want it, so with Off the engine gets none to draw. The
 * engine's own violence_hblood is the server's alone: set on a client it does nothing.
 */
export const BLOOD = ["server", "on", "off"] as const;
export type Blood = (typeof BLOOD)[number];

const oneOf = <T extends readonly (string | number)[]>(values: T) =>
  z.custom<T[number]>((v) => (values as readonly unknown[]).includes(v));

export const Graphics = z.object({
  resolution: oneOf(RESOLUTIONS),
  antialias: z.boolean(),
  anisotropy: oneOf(ANISOTROPY),
  dynamicLights: z.boolean(),
  shadows: z.boolean(),
  impacts: z.boolean(),
  smoke: z.boolean(),
  weather: z.boolean(),
  decals: oneOf(DECALS),
  bodies: oneOf(BODIES),
  /** cl_minmodels: every player in their team's stock model. Settings kept before it had this read it as on. */
  minModels: z.boolean().catch(true),
  /** The userinfo _blood (bloodCommand). Settings kept before it had this read it as the server's choice. */
  blood: z.enum(BLOOD).catch("server"),
});
export type Graphics = z.infer<typeof Graphics>;
export type Resolution = Graphics["resolution"];

export const PROFILES = {
  /**
   * What a new profile starts on: Performance's effects off, for smooth crowded fights, at 1080p with the sharpest
   * texture filtering, and every player in their own model. Picked by Frag16's owner from play on the official servers.
   */
  recommended: {
    resolution: "1080",
    antialias: false,
    anisotropy: 16,
    dynamicLights: false,
    shadows: false,
    impacts: false,
    smoke: false,
    weather: false,
    decals: 50,
    bodies: 10,
    minModels: false,
    blood: "server",
  },
  /** The smoothest crowded fights: 720p, and every effect that grows with the fight off. */
  performance: {
    resolution: "720",
    antialias: false,
    anisotropy: 1,
    dynamicLights: false,
    shadows: false,
    impacts: false,
    smoke: false,
    weather: false,
    decals: 50,
    bodies: 10,
    minModels: true,
    blood: "server",
  },
  best: {
    resolution: "native",
    // Multisampling every pixel of a high-density screen costs more than all the effects together: on a 1440 by 900
    // window on a Retina screen (2880 by 1800 pixels), a crowded fight ran at 80 frames a second with it and 116
    // without, and its slowest frames missed the screen's refresh. Pixels that small barely show jagged edges.
    antialias: false,
    anisotropy: 16,
    dynamicLights: true,
    shadows: true,
    impacts: true,
    smoke: true,
    weather: true,
    decals: 4096,
    bodies: 600,
    minModels: false,
    blood: "server",
  },
} as const satisfies Record<string, Graphics>;

export const PROFILE_NAMES = ["recommended", "performance", "best", "custom"] as const;
export type Profile = (typeof PROFILE_NAMES)[number];

/** A first custom mix, between the two profiles, for a player who picks Custom before changing anything. */
export const CUSTOM_START: Graphics = {
  resolution: "1080",
  antialias: false,
  anisotropy: 4,
  dynamicLights: true,
  shadows: false,
  impacts: true,
  smoke: false,
  weather: true,
  decals: 300,
  bodies: 600,
  minModels: true,
  blood: "server",
};

/**
 * The device pixels per CSS pixel the engine draws at, which sets its canvas's size (engine/display): enough for the
 * chosen height on a canvas `cssHeight` CSS pixels tall, never more than the screen has (`devicePixelRatio`).
 */
export function pixelRatioFor(resolution: Resolution, cssHeight: number, devicePixelRatio: number): number {
  const native = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  if (resolution === "native" || !(cssHeight > 0)) return native;
  return Math.min(native, Number(resolution) / cssHeight);
}

/** The size the engine draws at on a canvas of `width` by `height` CSS pixels. */
export function drawSize(
  resolution: Resolution,
  width: number,
  height: number,
  devicePixelRatio: number,
): { width: number; height: number } {
  const ratio = pixelRatioFor(resolution, height, devicePixelRatio);
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}

/** How many times fewer pixels than Native the engine draws at `resolution`: 1 when it draws them all. */
export function fewerPixels(resolution: Resolution, width: number, height: number, devicePixelRatio: number): number {
  const draws = drawSize(resolution, width, height, devicePixelRatio);
  const native = drawSize("native", width, height, devicePixelRatio);
  if (draws.width * draws.height >= native.width * native.height || draws.width * draws.height === 0) return 1;
  return (native.width * native.height) / (draws.width * draws.height);
}

const flag = (on: boolean) => (on ? "1" : "0");

/** The userinfo the server's blood plugin reads: none for the server's choice, which clears one set before. */
export function bloodCommand(blood: Blood): string {
  return blood === "server" ? 'setinfo _blood ""' : `setinfo _blood ${flag(blood === "on")}`;
}

/**
 * Console commands for the settings the engine reads while it runs, and the blood choice the join sends the server.
 * Resolution and anti-aliasing are set when it starts instead (engine/display).
 */
export function graphicsCommands(g: Graphics): string[] {
  return [
    `gl_msaa ${flag(g.antialias)}`,
    `gl_anisotropy ${g.anisotropy}`,
    // Every shot re-lights and re-uploads the lightmaps of the walls near it. Zombie Plague's flares need it, so its
    // servers turn it back on (match/modeSettings.ts).
    `r_dynamic ${flag(g.dynamicLights)}`,
    // cs16-client traces the ground under every player, every frame, for their shadow.
    `cl_shadows ${flag(g.shadows)}`,
    `cl_weapon_sparks ${flag(g.impacts)}`,
    `cl_weapon_wallpuff ${flag(g.impacts)}`,
    `cl_gunsmoke ${flag(g.smoke)}`,
    `cl_weather ${flag(g.weather)}`,
    `r_decals ${g.decals}`,
    `cl_corpsestay ${g.bodies}`,
    // cs16-client draws each team in one stock model (cl_min_t, cl_min_ct), loading two models, not eight. Zombie
    // Plague and War3FT turn it off (match/modeSettings.ts).
    `cl_minmodels ${flag(g.minModels)}`,
    bloodCommand(g.blood),
  ];
}

/** The profile these settings are, or "custom" when they are none of them. */
export function profileOf(g: Graphics): Profile {
  const same = (p: Graphics) => (Object.keys(p) as (keyof Graphics)[]).every((k) => p[k] === g[k]);
  return (Object.keys(PROFILES) as (keyof typeof PROFILES)[]).find((name) => same(PROFILES[name])) ?? "custom";
}
