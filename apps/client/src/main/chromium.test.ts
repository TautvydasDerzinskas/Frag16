import { describe, expect, it } from "vitest";
import { CHROMIUM_SWITCHES } from "./chromium";

describe("the client's Chromium switches", () => {
  it("runs the game on the faster GPU of a computer with two", () => {
    expect(CHROMIUM_SWITCHES).toContain("force_high_performance_gpu");
  });

  it("keeps the game's pace while the window is behind another one", () => {
    expect(CHROMIUM_SWITCHES).toEqual(
      expect.arrayContaining([
        "disable-renderer-backgrounding",
        "disable-background-timer-throttling",
        "disable-backgrounding-occluded-windows",
      ]),
    );
  });
});
