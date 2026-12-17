import { describe, expect, it } from "vitest";
import { clockText, formatClock } from "./clock";

describe("the round clock", () => {
  it("shows minutes and seconds, rounding up, and never below zero", () => {
    expect(formatClock(125_000)).toBe("2:05");
    expect(formatClock(124_001)).toBe("2:05");
    expect(formatClock(59_000)).toBe("0:59");
    expect(formatClock(-3_000)).toBe("0:00");
  });

  it("says the round's time, BOMB with the fuse where the server sends it, and nothing before the first round", () => {
    const now = 1_000_000;
    const hud = { warmupSeconds: null, roundEndsAt: now + 90_000, bomb: "none", bombEndsAt: null } as const;
    expect(clockText(hud, now)).toBe("1:30");
    expect(clockText({ ...hud, bomb: "planted" }, now)).toBe("BOMB");
    expect(clockText({ ...hud, bomb: "planted", bombEndsAt: now + 35_000 }, now)).toBe("BOMB 0:35");
    expect(clockText({ ...hud, roundEndsAt: null }, now)).toBeNull();
  });
});
