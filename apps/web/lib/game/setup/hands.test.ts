import { describe, expect, it } from "vitest";
import { BOB, DEFAULT_HANDS, Hands, handsCommands, showBob } from "./hands";

describe("the weapon in the player's hands", () => {
  it("shows it in the right hand, bobbing as much as the game's own, unless the player changes it", () => {
    expect(handsCommands(DEFAULT_HANDS)).toEqual(["r_drawviewmodel 1", "cl_righthand 1", "cl_bob 0.01"]);
    expect(handsCommands({ show: false, right: false, bob: 0 })).toEqual([
      "r_drawviewmodel 0",
      "cl_righthand 0",
      "cl_bob 0",
    ]);
  });

  it("sets the bob's amount, never cl_bobcycle, which cs16-client divides by", () => {
    expect(handsCommands({ ...DEFAULT_HANDS, bob: 1.25 })).toContain("cl_bob 0.0125");
    expect(handsCommands({ ...DEFAULT_HANDS, bob: 2 })).toContain("cl_bob 0.02");
    expect(handsCommands({ ...DEFAULT_HANDS, bob: 0.3 })).toContain("cl_bob 0.0025");
    expect(handsCommands(DEFAULT_HANDS).some((c) => c.startsWith("cl_bobcycle"))).toBe(false);
  });

  it("shows the bob as Off or a share of the game's", () => {
    expect([0, 0.25, 1, 2].map(showBob)).toEqual(["Off", "25%", "100%", "200%"]);
  });

  it("keeps the bob on the slider's steps", () => {
    expect(Hands.safeParse({ show: true, right: true, bob: BOB.max }).success).toBe(true);
    expect(Hands.safeParse({ show: true, right: true, bob: 0.3 }).success).toBe(false);
    expect(Hands.safeParse({ show: true, right: true, bob: 3 }).success).toBe(false);
  });
});
