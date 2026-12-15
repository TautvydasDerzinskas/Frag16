import { describe, expect, it } from "vitest";
import { filterCountryOptions } from "./country";

describe("scoreboard country filters", () => {
  it("searches by country name, ISO code, or capital without diacritic sensitivity", () => {
    expect(filterCountryOptions("lithuania", "All").map(({ code }) => code)).toContain("LT");
    expect(filterCountryOptions("lt", "All").map(({ code }) => code)).toContain("LT");
    expect(filterCountryOptions("cote", "All").map(({ code }) => code)).toContain("CI");
    expect(filterCountryOptions("Vilnius", "All").map(({ code }) => code)).toContain("LT");
  });

  it("filters both American continents together and other regions by continent", () => {
    const americas = filterCountryOptions("", "Americas");
    expect(americas.some(({ code }) => code === "US")).toBe(true);
    expect(americas.some(({ code }) => code === "BR")).toBe(true);
    expect(americas.some(({ code }) => code === "LT")).toBe(false);
    expect(filterCountryOptions("", "Europe").some(({ code }) => code === "LT")).toBe(true);
  });

  it("combines text and region filters", () => {
    expect(filterCountryOptions("l", "Europe").map(({ code }) => code)).toContain("LT");
    expect(filterCountryOptions("lithuania", "Asia")).toEqual([]);
  });
});
