import { describe, expect, it } from "vitest";
import {
  BRIGHTNESS,
  Brightness,
  DEFAULT_PICTURE,
  GAMMA,
  Gamma,
  liveCommands,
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
    expect(pictureCommands({ brightness: 0.5, gamma: 2.5, frameRate: "screen" })).toEqual([
      "brightness 0.5",
      "gamma 2.5",
      "gl_vsync 1",
    ]);
    // Off the screen's pace the engine would hold back to fps_max (72 online), and spin in each tick held back.
    expect(pictureCommands({ brightness: 0, gamma: 1.8, frameRate: "unlimited" })).toEqual([
      "brightness 0",
      "gamma 1.8",
      "gl_vsync 0",
      "fps_max 0",
      "sleeptime 0",
    ]);
  });

  it("starts a new profile at the brightest, with frames as fast as the computer draws them", () => {
    expect(DEFAULT_PICTURE).toEqual({ brightness: 1, gamma: 3, frameRate: "unlimited" });
    expect(BRIGHTNESS.start).toBe(BRIGHTNESS.max);
    expect(GAMMA.start).toBe(GAMMA.max);
    expect(pictureCommands(DEFAULT_PICTURE)).toEqual([
      "brightness 1",
      "gamma 3.0",
      "gl_vsync 0",
      "fps_max 0",
      "sleeptime 0",
    ]);
  });

  it("sets the engine's brightness on the slider's steps", () => {
    expect(pictureCommands({ brightness: 0.75, gamma: 3, frameRate: "screen" })[0]).toBe("brightness 0.75");
    expect(snap(BRIGHTNESS, 0.32)).toBe(0.3);
    expect(snap(BRIGHTNESS, 0.48)).toBe(0.5);
    expect(snap(BRIGHTNESS, -1)).toBe(0);
    expect(snap(BRIGHTNESS, 9)).toBe(1);
    // A broken value goes back to where the slider starts.
    expect(snap(BRIGHTNESS, Number.NaN)).toBe(BRIGHTNESS.start);
    expect(showBrightness(0.5)).toBe("0.5");
  });

  it("sets the engine's gamma on the slider's steps", () => {
    expect(snap(GAMMA, 2.04)).toBe(2);
    expect(snap(GAMMA, 0)).toBe(1.8);
    expect(snap(GAMMA, 9)).toBe(3);
    expect(snap(GAMMA, Number.NaN)).toBe(3);
    expect(liveCommands({ brightness: 0.9, gamma: 2.2 })).toEqual(["brightness 0.9", "gamma 2.2"]);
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
    expect(Brightness.safeParse(0.33).success).toBe(false);
    expect(Brightness.safeParse(2).success).toBe(false);
    expect(Gamma.safeParse(2.4).success).toBe(true);
    expect(Gamma.safeParse(2.45).success).toBe(false);
    expect(Gamma.safeParse(1.7).success).toBe(false);
    expect(Picture.safeParse({ brightness: 0, gamma: 3, frameRate: "fast" }).success).toBe(false);
    // An old brightness of 2 reads back as 1, and a profile without gamma gets the brightest.
    expect(Picture.parse({ brightness: 2, frameRate: "screen" })).toEqual({
      brightness: 1,
      gamma: 3,
      frameRate: "screen",
    });
  });
});
