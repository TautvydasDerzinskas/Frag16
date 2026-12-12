import { describe, expect, it } from "vitest";
import { cx } from "./cx";

describe("cx", () => {
  it("joins class names and skips falsy ones", () => {
    expect(cx("srv", false, "full", null, undefined, "", "sel")).toBe("srv full sel");
  });

  it("returns an empty string when nothing applies", () => {
    expect(cx(false, null)).toBe("");
  });
});
