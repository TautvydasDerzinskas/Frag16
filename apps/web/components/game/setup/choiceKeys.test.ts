import { describe, expect, it } from "vitest";
import { choiceIndex } from "./choiceKeys";

describe("setup section navigation", () => {
  it("wraps in both directions in the sidebar and phone menu", () => {
    expect(choiceIndex("ArrowDown", 5, 6)).toBe(0);
    expect(choiceIndex("ArrowRight", 2, 6)).toBe(3);
    expect(choiceIndex("ArrowLeft", 0, 6)).toBe(5);
    expect(choiceIndex("ArrowUp", 2, 6)).toBe(1);
  });

  it("jumps to the first and last choices and leaves other keys alone", () => {
    expect(choiceIndex("Home", 2, 6)).toBe(0);
    expect(choiceIndex("End", 2, 6)).toBe(5);
    expect(choiceIndex("Enter", 2, 6)).toBeUndefined();
    expect(choiceIndex("Tab", 2, 6)).toBeUndefined();
  });
});
