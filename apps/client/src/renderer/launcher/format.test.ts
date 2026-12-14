import { describe, expect, it } from "vitest";
import { installLine, megabytes, pingLevel, pingText } from "./format";

describe("the launcher's words", () => {
  it("say sizes in megabytes", () => {
    expect(megabytes(8_400_000)).toBe("8.4 MB");
    expect(megabytes(612_300_000)).toBe("612 MB");
  });

  it("say what an install does and how far it is", () => {
    expect(installLine({ step: "steamcmd", progress: null })).toEqual({ text: "Getting SteamCMD from Valve" });
    expect(installLine({ step: "game", progress: null })).toEqual({ text: "Signing in to Steam anonymously" });
    expect(installLine({ step: "game", progress: { stage: "downloading", done: 150e6, total: 600e6 } })).toEqual({
      text: "Getting the game files from Steam, downloading · 150 MB of 600 MB",
      done: 0.25,
    });
    expect(installLine({ step: "game", progress: { stage: "updating SteamCMD", done: 1e6, total: 4e6 } })).toEqual({
      text: "Updating SteamCMD · 1.0 MB of 4.0 MB",
      done: 0.25,
    });
    expect(installLine({ step: "maps", progress: { stage: "downloading", done: 53e6, total: 106e6 } })).toEqual({
      text: "Getting Frag16's map pack · 53 MB of 106 MB",
      done: 0.5,
    });
  });

  it("say a ping", () => {
    expect([pingLevel(18), pingLevel(60), pingLevel(140)]).toEqual(["good", "warn", "bad"]);
    expect([pingText(18), pingText(null), pingText(undefined)]).toEqual(["18 ms", "No answer", "…"]);
  });
});
