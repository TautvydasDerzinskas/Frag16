import { describe, expect, it } from "vitest";
import { Crosshair, crosshairCommands, DEFAULT_CROSSHAIR } from "./crosshair";

describe("the crosshair", () => {
  it("starts as the game's own", () => {
    expect(crosshairCommands(DEFAULT_CROSSHAIR)).toEqual([
      'cl_crosshair_color "50 250 50"',
      "cl_crosshair_size auto",
      "cl_crosshair_translucent 1",
      "cl_dynamiccrosshair 1",
    ]);
  });

  it("sets the colour, size, see-through and spreading the player chose", () => {
    expect(crosshairCommands({ colour: "lightblue", size: "small", translucent: false, dynamic: false })).toEqual([
      'cl_crosshair_color "50 250 250"',
      "cl_crosshair_size small",
      "cl_crosshair_translucent 0",
      "cl_dynamiccrosshair 0",
    ]);
  });

  it("reads back only colours and sizes the game has", () => {
    expect(Crosshair.safeParse({ ...DEFAULT_CROSSHAIR, colour: "pink" }).success).toBe(false);
    expect(Crosshair.safeParse({ ...DEFAULT_CROSSHAIR, size: "huge" }).success).toBe(false);
  });
});
