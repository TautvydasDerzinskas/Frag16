import { describe, expect, it } from "vitest";
import { FESTIVE_ABOUT, festiveCard } from "./about.ts";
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

describe("festiveCard", () => {
  const christmas = { day: "christmas", first: new Date(2026, 11, 24), last: new Date(2026, 11, 26) } as const;

  it("names the day, says what it is and when, and gives the mark its accessible name", () => {
    expect(festiveCard(christmas, "en-GB")).toEqual({
      label: "Frag16, dressed up for Christmas",
      name: "Christmas",
      about: "Merry Christmas and happy holidays!",
      when: expect.stringMatching(/^24\s?–\s?26 December$/),
    });
  });

  it("writes the days as the reader's language does", () => {
    expect(festiveCard(christmas, "en-US").when).toMatch(/^December 24\s?–\s?26$/);
  });
});
