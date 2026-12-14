import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MAP_PICTURE_SIZES, MAP_PICTURES, mapPicture } from "@frag16/protocol/maps";
import { describe, expect, it } from "vitest";
import { PICTURES, THUMB } from "./maps";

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
});
