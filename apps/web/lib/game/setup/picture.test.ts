import { describe, expect, it } from "vitest";
import {
  BRIGHTNESS,
  Brightness,
  DEFAULT_PICTURE,
  mouseCommands,
  Picture,
  pictureCommands,
  SENSITIVITY,
  Sensitivity,
  showBrightness,
  snap,
} from "./picture";

describe("picture and mouse settings", () => {
  it("paces frames with the screen unless the player asks for an unlimited rate", () => {
    expect(pictureCommands({ brightness: 0.5, frameRate: "screen" })).toEqual(["brightness 0.5", "gl_vsync 1"]);
    // Off the screen's pace the engine would hold back to fps_max (72 online), and spin in each tick held back.
    expect(pictureCommands({ brightness: 0, frameRate: "unlimited" })).toEqual([
      "brightness 0",
      "gl_vsync 0",
      "fps_max 0",
      "sleeptime 0",
    ]);
  });

  it("starts a new profile at the brightest, with frames as fast as the computer draws them", () => {
    expect(DEFAULT_PICTURE).toEqual({ brightness: 2, frameRate: "unlimited" });
    expect(BRIGHTNESS.start).toBe(BRIGHTNESS.max);
    expect(pictureCommands(DEFAULT_PICTURE)).toEqual(["brightness 2", "gl_vsync 0", "fps_max 0", "sleeptime 0"]);
  });

  it("sets the engine's brightness on the slider's steps", () => {
    expect(pictureCommands({ brightness: 1.75, frameRate: "screen" })[0]).toBe("brightness 1.75");
    expect(snap(BRIGHTNESS, 0.3)).toBe(0.25);
    expect(snap(BRIGHTNESS, 0.4)).toBe(0.5);
    expect(snap(BRIGHTNESS, -1)).toBe(0);
    expect(snap(BRIGHTNESS, 9)).toBe(2);
    // A broken value goes back to where the slider starts.
    expect(snap(BRIGHTNESS, Number.NaN)).toBe(BRIGHTNESS.start);
    expect(showBrightness(1.5)).toBe("1.5");
  });

  it("sets mouse sensitivity with one decimal, as the game's options show it", () => {
    expect(mouseCommands(SENSITIVITY.start)).toEqual(["sensitivity 3.0"]);
    expect(mouseCommands(2.36)).toEqual(["sensitivity 2.4"]);
    // Steps of 0.1 add up float noise: 0.5 + 26 steps is 3.1000000000000005.
    expect(snap(SENSITIVITY, 0.5 + 26 * 0.1)).toBe(3.1);
    expect(mouseCommands(0.1)).toEqual(["sensitivity 0.5"]);
    expect(mouseCommands(12)).toEqual(["sensitivity 10.0"]);
  });

  it("reads back only values a slider could have set", () => {
    expect(Sensitivity.safeParse(3.1).success).toBe(true);
    expect(Sensitivity.safeParse(10).success).toBe(true);
    expect(Sensitivity.safeParse(3.05).success).toBe(false);
    expect(Sensitivity.safeParse(0.4).success).toBe(false);
    expect(Brightness.safeParse(0.75).success).toBe(true);
    expect(Brightness.safeParse(0.3).success).toBe(false);
    expect(Brightness.safeParse(2.25).success).toBe(false);
    expect(Picture.safeParse({ brightness: 0, frameRate: "fast" }).success).toBe(false);
  });
});
