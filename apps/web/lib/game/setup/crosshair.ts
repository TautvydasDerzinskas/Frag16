// The crosshair the game draws, as cs16-client sets it (its ammo HUD's cl_crosshair_* settings). Pure.
import { z } from "zod";

/** Counter-Strike 1.6's crosshair colours, as its options offer them. */
export const CROSSHAIR_COLOURS = [
  { id: "green", name: "Green", rgb: [50, 250, 50] },
  { id: "red", name: "Red", rgb: [250, 50, 50] },
  { id: "blue", name: "Blue", rgb: [50, 50, 250] },
  { id: "yellow", name: "Yellow", rgb: [250, 250, 50] },
  { id: "lightblue", name: "Light blue", rgb: [50, 250, 250] },
] as const;
export type CrosshairColour = (typeof CROSSHAIR_COLOURS)[number]["id"];

/** cl_crosshair_size: "auto" follows the screen's resolution. */
export const CROSSHAIR_SIZES = ["auto", "small", "medium", "large"] as const;

export const Crosshair = z.object({
  colour: z.enum(CROSSHAIR_COLOURS.map((c) => c.id) as [CrosshairColour, ...CrosshairColour[]]),
  size: z.enum(CROSSHAIR_SIZES),
  /** Drawn additively, so the scene shows through it. */
  translucent: z.boolean(),
  /** Spreads while moving and shooting, as the bullets do. */
  dynamic: z.boolean(),
});
export type Crosshair = z.infer<typeof Crosshair>;

/** The game's own: green, its size by the resolution, see-through, spreading. */
export const DEFAULT_CROSSHAIR: Crosshair = { colour: "green", size: "auto", translucent: true, dynamic: true };

export const crosshairRgb = (colour: CrosshairColour): readonly [number, number, number] =>
  CROSSHAIR_COLOURS.find((c) => c.id === colour)!.rgb;

export function crosshairCommands(c: Crosshair): string[] {
  return [
    `cl_crosshair_color "${crosshairRgb(c.colour).join(" ")}"`,
    `cl_crosshair_size ${c.size}`,
    `cl_crosshair_translucent ${c.translucent ? 1 : 0}`,
    `cl_dynamiccrosshair ${c.dynamic ? 1 : 0}`,
  ];
}
