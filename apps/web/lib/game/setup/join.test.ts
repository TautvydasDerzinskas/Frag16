import { describe, expect, it } from "vitest";
import { PROFILES } from "./graphics";
import { joinSetupFor } from "./join";
import { defaultSetup } from "./setup";
import { SPRAY_FILE } from "./spray";

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);

describe("joining with the setup", () => {
  it("draws at the chosen resolution and sends the spray", async () => {
    const canvas = { clientHeight: 900 };
    let ratio = 2;
    const join = await joinSetupFor(defaultSetup("Viper"), {
      canvas,
      devicePixelRatio: () => ratio,
      sprayPng: async () => png,
    });
    expect(join.name).toBe("Viper");
    expect(join.display?.antialias).toBe(false);
    // Performance draws 720 lines on a 900-pixel window, however many the screen has.
    expect(join.display?.pixelRatio?.()).toBe(0.8);
    canvas.clientHeight = 1440;
    ratio = 1;
    expect(join.display?.pixelRatio?.()).toBe(0.5);
    expect(join.files).toEqual([{ path: SPRAY_FILE, data: png }]);
    expect(join.commands).toContain("cl_logoext png");
  });

  it("joins without a spray when it can't be made", async () => {
    const setup = { ...defaultSetup("Viper"), graphics: { ...PROFILES.best } };
    for (const sprayPng of [async () => undefined, async () => Promise.reject(new Error("no canvas"))]) {
      const join = await joinSetupFor(setup, { canvas: { clientHeight: 900 }, devicePixelRatio: () => 2, sprayPng });
      expect(join.files).toEqual([]);
      expect(join.commands).not.toContain("cl_logoext png");
      expect(join.display?.antialias).toBe(true);
      expect(join.display?.pixelRatio?.()).toBe(2);
    }
  });
});
