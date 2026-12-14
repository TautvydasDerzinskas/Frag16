import { describe, expect, it } from "vitest";
import { HUD_BASE, HUD_SIZE_RANGE, hudLength, hudSize } from "./hudSize";

describe("the HUD's size for the game picture", () => {
  it("keeps its share of the picture from 720p to 4K", () => {
    expect(hudSize({ width: 1280, height: 720 })).toBe(1);
    expect(hudSize({ width: 1920, height: 1080 })).toBe(1.5);
    expect(hudSize({ width: 2560, height: 1440 })).toBe(2);
    expect(hudSize({ width: 3840, height: 2160 })).toBe(3);
  });

  it("grows by what fits: the height on an ultrawide, the width on a 4:3 screen", () => {
    expect(hudSize({ width: 3440, height: 1440 })).toBe(2);
    expect(hudSize({ width: 2560, height: 1600 })).toBe(2);
    expect(hudSize({ width: 1600, height: 1200 })).toBe(1.25);
  });

  it("never draws smaller than designed, on a phone or a small window", () => {
    expect(hudSize({ width: 844, height: 390 })).toBe(HUD_SIZE_RANGE.min);
    expect(hudSize({ width: 390, height: 844 })).toBe(HUD_SIZE_RANGE.min);
    expect(hudSize({ width: 1024, height: 640 })).toBe(HUD_SIZE_RANGE.min);
  });

  it("stops growing past 4K", () => {
    expect(hudSize({ width: 5120, height: 2880 })).toBe(HUD_SIZE_RANGE.max);
    expect(hudSize({ width: 7680, height: 4320 })).toBe(HUD_SIZE_RANGE.max);
  });

  it("rounds down to the two decimals the engine's hud_scale takes", () => {
    // 1366 × 768, a common laptop: 1.0671…
    expect(hudSize({ width: 1366, height: 768 })).toBe(1.06);
    // A browser's window in full screen loses a few pixels to nothing, and doesn't jump a step for one.
    expect(hudSize({ width: 1919, height: 1079 })).toBe(1.49);
    // Exactly 1.15 times, which floating point holds as 1.1499…: not a step down.
    expect(hudSize({ width: 1472, height: 828 })).toBe(1.15);
  });

  it("lays the HUD out on a picture at least HUD_BASE wide whenever it grows, as the engine needs", () => {
    // The engine leaves hud_scale off when its HUD's virtual screen is under hud_scale_minimal_width (640).
    const grown: { width: number; height: number }[] = [];
    for (let width = 600; width <= 8000; width += 37) {
      for (const aspect of [4 / 3, 16 / 10, 16 / 9, 21 / 9]) {
        const height = Math.round(width / aspect);
        const size = hudSize({ width, height });
        if (size > 1) grown.push({ width: width / size, height: height / size });
      }
    }
    expect(grown.length).toBeGreaterThan(100);
    expect(Math.min(...grown.map((g) => g.width))).toBeGreaterThanOrEqual(HUD_BASE.width);
    expect(Math.min(...grown.map((g) => g.height))).toBeGreaterThanOrEqual(HUD_BASE.height);
  });

  it("gives a picture of no size, or one not yet measured, the designed size", () => {
    expect(hudSize({ width: 0, height: 0 })).toBe(1);
    expect(hudSize({ width: Number.NaN, height: 720 })).toBe(1);
    expect(hudSize({ width: -5, height: 900 })).toBe(1);
  });
});

describe("a HUD length set from code", () => {
  it("grows with the HUD as the stylesheets' hud(n) does, to a tenth of a pixel", () => {
    expect(hudLength(118)).toBe("calc(118 * var(--hud-px, 1px))");
    expect(hudLength(59.04)).toBe("calc(59 * var(--hud-px, 1px))");
    expect(hudLength(-3.25)).toBe("calc(-3.2 * var(--hud-px, 1px))");
    // Nothing a browser would drop the whole declaration for.
    expect(hudLength(Number.NaN)).toBe("calc(0 * var(--hud-px, 1px))");
    expect(hudLength(Number.POSITIVE_INFINITY)).toBe("calc(0 * var(--hud-px, 1px))");
  });
});
