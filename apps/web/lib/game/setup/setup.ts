// What a player chooses before joining (design/play-setup.html, option A): name, spray, crosshair, a graphics
// profile and the settings under it, and the FPS counter. Kept in the browser between visits, read back with Zod, and
// turned into the console commands a join runs. Pure, so it is unit tested.
import { checkPlayerName } from "@frag16/protocol";
import { z } from "zod";
import { megabytes } from "../content/plan";
import type { JoinStatus } from "../session";
import { Crosshair, crosshairCommands, DEFAULT_CROSSHAIR } from "./crosshair";
import { CUSTOM_START, Graphics, graphicsCommands, PROFILE_NAMES, PROFILES, type Profile } from "./graphics";
import { DEFAULT_SPRAY, Spray } from "./spray";

export type PlaySetup = {
  name: string;
  spray: Spray;
  crosshair: Crosshair;
  profile: Profile;
  /** The settings in use: a profile's, or the player's own. */
  graphics: Graphics;
  /** The player's own mix, kept while a profile is picked, for when they pick Custom again. */
  custom: Graphics;
  /** The engine's FPS counter (cl_showfps). */
  fps: boolean;
};

export function defaultSetup(name: string): PlaySetup {
  return {
    name,
    spray: DEFAULT_SPRAY,
    crosshair: DEFAULT_CROSSHAIR,
    profile: "performance",
    graphics: { ...PROFILES.performance },
    custom: { ...CUSTOM_START },
    fps: false,
  };
}

// Each part falls back on its own, so one stale or broken part doesn't throw away the rest.
const Stored = z.object({
  spray: Spray.optional().catch(undefined),
  crosshair: Crosshair.optional().catch(undefined),
  profile: z.enum(PROFILE_NAMES).optional().catch(undefined),
  custom: Graphics.optional().catch(undefined),
  fps: z.boolean().optional().catch(undefined),
});

/** The setup kept under `key`, or the defaults, with `name` (the page keeps the name on its own). */
export function readSetup(storage: Storage | null, key: string, name: string): PlaySetup {
  const fallback = defaultSetup(name);
  let raw: unknown;
  try {
    raw = JSON.parse(storage?.getItem(key) ?? "null");
  } catch {
    return fallback;
  }
  const parsed = Stored.safeParse(raw);
  if (!parsed.success) return fallback;
  const kept = parsed.data;
  const custom = kept.custom ?? fallback.custom;
  const profile = kept.profile ?? fallback.profile;
  return {
    name,
    spray: kept.spray ?? fallback.spray,
    crosshair: kept.crosshair ?? fallback.crosshair,
    profile,
    graphics: profile === "custom" ? { ...custom } : { ...PROFILES[profile] },
    custom,
    fps: kept.fps ?? fallback.fps,
  };
}

/** Keeps the setup under `key`, except the name. A full or refused storage only means choosing again next time. */
export function writeSetup(storage: Storage | null, key: string, setup: PlaySetup): void {
  const { spray, crosshair, profile, custom, fps } = setup;
  try {
    storage?.setItem(key, JSON.stringify({ spray, crosshair, profile, custom, fps }));
  } catch {
    // Nothing to keep it in.
  }
}

/** Picks a profile: its settings, or the player's own mix for Custom. */
export function withProfile(setup: PlaySetup, profile: Profile): PlaySetup {
  return { ...setup, profile, graphics: profile === "custom" ? { ...setup.custom } : { ...PROFILES[profile] } };
}

/** Changes one setting, which makes the settings the player's own. */
export function withSetting<K extends keyof Graphics>(setup: PlaySetup, key: K, value: Graphics[K]): PlaySetup {
  const graphics = { ...setup.graphics, [key]: value };
  return { ...setup, profile: "custom", graphics, custom: { ...graphics } };
}

/** Why the name can't be used, or undefined when it can. */
export function nameProblem(name: string): string | undefined {
  const check = checkPlayerName(name);
  return check.ok ? undefined : check.error;
}

/**
 * Console commands for the setup, run before connecting: the crosshair, the graphics settings, the FPS counter, and
 * the spray the page wrote to logos/remapped.png (`sprayFile`), which the engine sends the server as the player's.
 */
export function setupCommands(setup: PlaySetup, sprayFile: boolean): string[] {
  return [
    ...crosshairCommands(setup.crosshair),
    ...graphicsCommands(setup.graphics),
    `cl_showfps ${setup.fps ? 1 : 0}`,
    ...(sprayFile ? ["cl_logoext png"] : []),
  ];
}

/** What the setup window says about the game files downloading behind it. */
export function downloadLine(status: JoinStatus): string {
  if (status.toDownload > 0 && status.downloaded < status.toDownload)
    return `Game files ${megabytes(status.downloaded)} of ${megabytes(status.toDownload)} MB`;
  return status.detail;
}
