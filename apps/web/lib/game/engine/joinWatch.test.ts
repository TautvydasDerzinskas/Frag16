import { describe, expect, it } from "vitest";
import { DOWNLOAD_STALL_MS, JoinWatch, STALL_MS } from "./joinWatch";

describe("join stall detection", () => {
  it("gives up after 30 s without progress", () => {
    const w = new JoinWatch(0);
    expect(w.stalled(STALL_MS)).toBe(false);
    expect(w.stalled(STALL_MS + 1)).toBe(true);
  });

  it("waits longer between files while the engine downloads them itself (31 s gaps were measured)", () => {
    const w = new JoinWatch(0);
    w.progress("connected", 1_000);
    w.progress("downloaded", 2_000);
    expect(w.stalled(2_000 + 45_000)).toBe(false);
    expect(w.stalled(2_000 + DOWNLOAD_STALL_MS + 1)).toBe(true);
  });

  it("goes back to the short limit once the map loads", () => {
    const w = new JoinWatch(0);
    w.progress("verifying", 1_000);
    w.progress("loading", 2_000);
    expect(w.stalled(2_000 + STALL_MS + 1)).toBe(true);
  });
});
