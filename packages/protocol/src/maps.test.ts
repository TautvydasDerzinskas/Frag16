import { describe, expect, it } from "vitest";
import { MAP_PICTURE_SIZES, MAP_PICTURES, type MapPictureManifest, mapPicture, STOCK_MAPS } from "./maps";

const pictures: MapPictureManifest = {
  de_dust2: { thumb: "de_dust2.thumb.webp", backdrop: "de_dust2.backdrop.webp" },
};

describe("map pictures", () => {
  it("finds a map's picture at each size, whatever the case the server reports", () => {
    expect(mapPicture("de_dust2", "thumb", "/maps", pictures)).toEqual({
      src: "/maps/de_dust2.thumb.webp",
      width: 96,
      height: 60,
    });
    expect(mapPicture("DE_Dust2", "backdrop", "/maps", pictures)).toEqual({
      src: "/maps/de_dust2.backdrop.webp",
      width: 1280,
      height: 800,
    });
  });

  it("puts the file under whichever folder the app serves pictures from", () => {
    expect(mapPicture("de_dust2", "thumb", "/maps/", pictures)?.src).toBe("/maps/de_dust2.thumb.webp");
    expect(mapPicture("de_dust2", "thumb", "/play/maps", pictures)?.src).toBe("/play/maps/de_dust2.thumb.webp");
    expect(mapPicture("de_dust2", "thumb", "https://frag16.com/maps", pictures)?.src).toBe(
      "https://frag16.com/maps/de_dust2.thumb.webp",
    );
  });

  it("has no picture for a map that isn't listed, or for an object's own keys", () => {
    expect(mapPicture("de_nuke", "thumb", "/maps", pictures)).toBeUndefined();
    expect(mapPicture("toString", "thumb", "/maps", pictures)).toBeUndefined();
    expect(mapPicture("__proto__", "backdrop", "/maps", pictures)).toBeUndefined();
  });

  it("sizes the thumbnail for the list's 48 × 30 at twice the pixels, and the backdrop at 16:10", () => {
    expect(MAP_PICTURE_SIZES.thumb).toEqual({ width: 2 * 48, height: 2 * 30 });
    expect(MAP_PICTURE_SIZES.backdrop.width / MAP_PICTURE_SIZES.backdrop.height).toBe(16 / 10);
  });

  it("has a picture of every stock map, and the server list finds it", () => {
    expect(STOCK_MAPS).toHaveLength(25);
    expect(Object.keys(MAP_PICTURES).toSorted()).toEqual([...STOCK_MAPS].toSorted());
    expect(mapPicture("de_dust2", "thumb", "/maps")).toEqual({
      src: "/maps/de_dust2.thumb.jpg",
      width: 96,
      height: 60,
    });
  });

  it("lists each map in lower case, with a plain file at every size named for the map", () => {
    for (const [map, files] of Object.entries(MAP_PICTURES)) {
      expect(map).toMatch(/^[a-z0-9_\-.]{1,32}$/);
      expect(Object.keys(files).toSorted()).toEqual(Object.keys(MAP_PICTURE_SIZES).toSorted());
      for (const file of Object.values(files)) {
        expect(file).toMatch(/^[a-z0-9_\-.]+\.(webp|png|jpg)$/);
        expect(file.startsWith(`${map}.`)).toBe(true);
      }
    }
  });
});
