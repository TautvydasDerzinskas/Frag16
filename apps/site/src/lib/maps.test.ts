import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MAP_PICTURE_SIZES, MAP_PICTURES, mapPicture } from "@frag16/protocol/maps";
import { describe, expect, it } from "vitest";
import { PICTURES, THUMB } from "./maps";

describe("map pictures", () => {
  it("fits the larger server list previews without upscaling the source images", () => {
    expect(THUMB).toEqual({ width: 76, height: 46 });
    expect(MAP_PICTURE_SIZES.thumb.width).toBeGreaterThanOrEqual(THUMB.width);
    expect(MAP_PICTURE_SIZES.thumb.height).toBeGreaterThanOrEqual(THUMB.height);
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
