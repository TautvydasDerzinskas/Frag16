import { describe, expect, it } from "vitest";
import { mapKindLabel, nameTile } from "./mapKind";

describe("map kinds", () => {
  it("gives a map without a picture a name tile from its prefix", () => {
    expect(nameTile("de_dust2")).toEqual({ kind: "de", tag: "DE", name: "dust2" });
    expect(nameTile("cs_office")).toEqual({ kind: "cs", tag: "CS", name: "office" });
    expect(nameTile("as_oilrig")).toEqual({ kind: "as", tag: "AS", name: "oilrig" });
    expect(nameTile("fy_pool_day")).toEqual({ kind: "other", tag: "FY", name: "pool_day" });
    expect(nameTile("DE_Train")).toEqual({ kind: "de", tag: "DE", name: "Train" });
    expect(nameTile("crossfire")).toEqual({ kind: "other", tag: "", name: "crossfire" });
    expect(nameTile("_x")).toEqual({ kind: "other", tag: "", name: "_x" });
    expect(nameTile("de_")).toEqual({ kind: "other", tag: "", name: "de_" });
  });

  it("says what kind of map it is, for the common prefixes", () => {
    expect(mapKindLabel("de_dust2")).toBe("Bomb defusal");
    expect(mapKindLabel("CS_Office")).toBe("Hostage rescue");
    expect(mapKindLabel("as_oilrig")).toBe("Assassination");
    expect(mapKindLabel("fy_pool_day")).toBe("Fight yard");
    expect(mapKindLabel("surf_ski")).toBeNull();
    expect(mapKindLabel("crossfire")).toBeNull();
  });
});
