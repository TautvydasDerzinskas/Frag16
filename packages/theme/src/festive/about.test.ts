import { describe, expect, it } from "vitest";
import { FESTIVE_ABOUT } from "./about.ts";
import { FESTIVE_DAYS } from "./days.ts";

describe("FESTIVE_ABOUT", () => {
  it("names and describes every festive day, and no other", () => {
    expect(Object.keys(FESTIVE_ABOUT).toSorted()).toEqual([...FESTIVE_DAYS].toSorted());
    for (const day of FESTIVE_DAYS) {
      expect(FESTIVE_ABOUT[day].name.trim()).not.toBe("");
      expect(FESTIVE_ABOUT[day].about).toMatch(/[.!…]$/);
    }
  });

  it("says when Frag16 was born", () => {
    expect(FESTIVE_ABOUT.birthday.about).toContain("13 December 2026");
  });
});
