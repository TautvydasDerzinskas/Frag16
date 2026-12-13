import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MAP_PICTURE_SIZES, MAP_PICTURES, mapPicture } from "@frag16/protocol/maps";
import { describe, expect, it } from "vitest";
import { nameTile, PICTURES, THUMB } from "./maps";

describe("map pictures", () => {
  it("shows the manifest's thumbnail file in the list's 48 × 30, at twice the pixels", () => {
    expect(THUMB).toEqual({ width: 48, height: 30 });
    expect(MAP_PICTURE_SIZES.thumb).toEqual({ width: 2 * THUMB.width, height: 2 * THUMB.height });
  });

  it("serves every thumbnail the manifest lists from public/maps/", () => {
    const pub = fileURLToPath(new URL("../../public", import.meta.url));
    for (const map of Object.keys(MAP_PICTURES)) {
      const src = mapPicture(map, "thumb", PICTURES)?.src ?? "";
      expect(src.startsWith(`${PICTURES}/`)).toBe(true);
      expect(existsSync(`${pub}${src}`), src).toBe(true);
    }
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
