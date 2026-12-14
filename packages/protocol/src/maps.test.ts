import { describe, expect, it } from "vitest";
import {
  ALL_PACK_MAPS,
  MAP_PICTURE_SIZES,
  MAP_PICTURES,
  type MapPictureManifest,
  mapPicture,
  mapsForMode,
  MODE_MAPS,
  PACK_MAPS,
  STOCK_MAPS,
} from "./maps";
import { GAME_MODES } from "./registry";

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

  it("has a picture of every stock and map pack map, and the server list finds it", () => {
    expect(STOCK_MAPS).toHaveLength(25);
    expect(Object.keys(MAP_PICTURES).toSorted()).toEqual([...STOCK_MAPS, ...ALL_PACK_MAPS].toSorted());
    expect(mapPicture("zm_dust2", "thumb", "/maps")?.src).toBe("/maps/zm_dust2.thumb.jpg");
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

describe("the maps each game mode offers", () => {
  const zombie = MODE_MAPS.zombie;
  const gungame = MODE_MAPS.gungame;

  it("lists every map once, stock or pack", () => {
    const all = [...STOCK_MAPS, ...ALL_PACK_MAPS];
    expect(new Set(all).size).toBe(all.length);
  });

  it("keeps the maps made for one mode under that mode, by their names", () => {
    expect(zombie.length).toBeGreaterThan(0);
    expect(gungame.length).toBeGreaterThan(0);
    for (const map of zombie) expect(map).toMatch(/^zm_/);
    for (const map of gungame) expect(map).toMatch(/^gg_/);
    for (const map of [...STOCK_MAPS, ...PACK_MAPS]) expect(map).not.toMatch(/^(zm|gg)_/);
  });

  it("names only real game modes", () => {
    for (const mode of Object.keys(MODE_MAPS)) expect(GAME_MODES).toContain(mode);
  });

  it("offers a server without Zombie Plague or GunGame no zm_ or gg_ map", () => {
    for (const mode of ["classic", "csdm", "war3", "unknown"]) {
      const maps = mapsForMode(mode);
      expect(maps).toEqual([...STOCK_MAPS, ...PACK_MAPS]);
      expect(maps.filter((map) => /^(zm|gg)_/.test(map))).toEqual([]);
    }
  });

  it("lists a mode's own maps first, then the rest, and never another mode's", () => {
    expect(mapsForMode("zombie")).toEqual([...zombie, ...STOCK_MAPS, ...PACK_MAPS]);
    expect(mapsForMode("gungame")).toEqual([...gungame, ...STOCK_MAPS, ...PACK_MAPS]);
    expect(mapsForMode("zombie").some((map) => gungame.includes(map))).toBe(false);
    expect(mapsForMode("gungame").some((map) => zombie.includes(map))).toBe(false);
  });

  it("lists the stock maps in the order the app gives, and ignores an object's own keys as modes", () => {
    expect(mapsForMode("zombie", ["de_nuke", "de_dust2"]).slice(zombie.length, zombie.length + 2)).toEqual([
      "de_nuke",
      "de_dust2",
    ]);
    expect(mapsForMode("toString")).toEqual([...STOCK_MAPS, ...PACK_MAPS]);
  });
});
