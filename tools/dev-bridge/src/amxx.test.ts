import { describe, expect, it } from "vitest";
import { amxxSettings } from "./amxx.js";

describe("amxxSettings", () => {
  it("runs the requested plugins when Frag16 Server has an AMX Mod X build", () => {
    expect(amxxSettings("/build/amxx-darwin-arm64", ["war3ft"])).toEqual({ enabled: true, plugins: ["war3ft"] });
  });

  it("turns AMX Mod X off where there is no build, so Frag16 Server's launch plan doesn't throw", () => {
    expect(amxxSettings(null, ["war3ft"])).toEqual({ enabled: false, plugins: [] });
  });
});
