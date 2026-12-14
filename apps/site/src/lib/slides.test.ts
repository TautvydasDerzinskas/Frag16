import { describe, expect, it } from "vitest";
import { keyStep, swipeStep, wrap } from "./slides";

describe("a slideshow's steps", () => {
  it("go round at either end", () => {
    expect(wrap(7, 7)).toBe(0);
    expect(wrap(-1, 7)).toBe(6);
    expect(wrap(3, 7)).toBe(3);
  });

  it("follow the arrow keys, and jump with Home and End", () => {
    expect(keyStep("ArrowRight", 6, 7)).toBe(0);
    expect(keyStep("ArrowLeft", 0, 7)).toBe(6);
    expect(keyStep("Home", 4, 7)).toBe(0);
    expect(keyStep("End", 1, 7)).toBe(6);
    expect(keyStep("ArrowDown", 1, 7)).toBeUndefined();
    expect(keyStep("Enter", 1, 7)).toBeUndefined();
  });

  it("take a long sideways swipe as a step, and leave scrolls and taps alone", () => {
    expect(swipeStep(-80, 10)).toBe(1);
    expect(swipeStep(80, -10)).toBe(-1);
    expect(swipeStep(-20, 0)).toBe(0);
    expect(swipeStep(-60, 70)).toBe(0);
  });
});
