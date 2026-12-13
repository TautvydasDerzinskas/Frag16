import { describe, expect, it } from "vitest";
import { MAP_PICTURES, mapPicture, nameTile, THUMB } from "./maps";

describe("map pictures", () => {
  it("finds a map's picture whatever the case the server reports", () => {
    const pictures = { de_dust2: { src: "/maps/de_dust2.webp" } };
    expect(mapPicture("de_dust2", pictures)).toEqual({ src: "/maps/de_dust2.webp" });
    expect(mapPicture("DE_Dust2", pictures)).toEqual({ src: "/maps/de_dust2.webp" });
    expect(mapPicture("de_nuke", pictures)).toBeUndefined();
    expect(mapPicture("toString", pictures)).toBeUndefined();
  });

  it("keeps every picture under /maps/, named for its map, at the list's size", () => {
    for (const [map, picture] of Object.entries(MAP_PICTURES)) {
      expect(map).toMatch(/^[a-z0-9_\-.]{1,32}$/);
      expect(picture.src).toMatch(new RegExp(`^/maps/${map.replaceAll(".", "\\.")}\\.(webp|png|jpg)$`));
    }
    expect(THUMB).toEqual({ width: 48, height: 30 });
  });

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
});
