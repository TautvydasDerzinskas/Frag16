import { describe, expect, it } from "vitest";
import { RADAR_PLACEMENTS, type RadarManifest, radarFiles, radarPicture, radarPixel } from "./radar";

const placements: RadarManifest = {
  de_dust2: { left: -2624, top: 3840, unitsPerPixel: 3, width: 1536, height: 1814 },
};

describe("radar pictures", () => {
  it("finds a map's picture and mask, whatever the case the server reports", () => {
    expect(radarPicture("DE_Dust2", "/play/maps/", placements)).toEqual({
      left: -2624,
      top: 3840,
      unitsPerPixel: 3,
      width: 1536,
      height: 1814,
      src: "/play/maps/de_dust2.radar.jpg",
      mask: "/play/maps/de_dust2.radar-mask.png",
    });
  });

  it("has none for a map that isn't listed, or for an object's own keys", () => {
    expect(radarPicture("de_custom", "/maps", placements)).toBeUndefined();
    expect(radarPicture("constructor", "/maps", placements)).toBeUndefined();
    expect(radarPicture("__proto__", "/maps", placements)).toBeUndefined();
  });

  it("puts a point of the map on its picture, north up", () => {
    const dust2 = placements.de_dust2!;
    expect(radarPixel(dust2, -2624, 3840)).toEqual({ u: 0, v: 0 });
    expect(radarPixel(dust2, -2624 + 300, 3840 - 600)).toEqual({ u: 100, v: 200 }); // east is right, south is down
  });

  it("lists only maps whose pictures lie within their size limit", () => {
    for (const [map, p] of Object.entries(RADAR_PLACEMENTS)) {
      expect(map).toBe(map.toLowerCase());
      expect(Math.max(p.width, p.height)).toBeLessThanOrEqual(4096);
      expect(p.unitsPerPixel).toBeGreaterThan(0);
      expect(radarFiles(map).picture).toBe(`${map}.radar.jpg`);
    }
  });
});
