import { describe, expect, it } from "vitest";
import { openInFullscreen } from "./fullscreen";

describe("the game page's full screen", () => {
  it("borrows the click before it asks for full screen", async () => {
    const steps: string[] = [];
    await openInFullscreen(
      { allowFullscreen: async () => void steps.push("allowed") },
      { enter: async () => void steps.push("entered") },
    );
    expect(steps).toEqual(["allowed", "entered"]);
  });

  it("still asks, and opens the game either way, when the click can't be borrowed", async () => {
    const steps: string[] = [];
    await expect(
      openInFullscreen(
        { allowFullscreen: () => Promise.reject(new Error("Render frame was disposed")) },
        { enter: async () => void steps.push("entered") },
      ),
    ).resolves.toBeUndefined();
    expect(steps).toEqual(["entered"]);
  });
});
