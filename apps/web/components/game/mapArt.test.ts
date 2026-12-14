import { describe, expect, it } from "vitest";
import { backdropOf, markShown, radarOf, wasShown } from "./mapArt";

describe("the loading screen's map picture", () => {
  it("is the map's backdrop from the folder the page serves pictures from", () => {
    expect(backdropOf("de_dust2", "maps")).toEqual({ src: "maps/de_dust2.backdrop.jpg", width: 1280, height: 800 });
    expect(backdropOf("DE_Inferno", "/play/maps/")?.src).toBe("/play/maps/de_inferno.backdrop.jpg");
  });

  it("is none for a map without a picture, or on a page that serves none", () => {
    expect(backdropOf("fy_snow", "maps")).toBeUndefined();
    expect(backdropOf("de_dust2", undefined)).toBeUndefined();
  });

  it("remembers the pictures this page has shown", () => {
    expect(wasShown("maps/de_nuke.backdrop.jpg")).toBe(false);
    markShown("maps/de_nuke.backdrop.jpg");
    expect(wasShown("maps/de_nuke.backdrop.jpg")).toBe(true);
  });
});

describe("the radar's map picture", () => {
  it("is the map's view from above, and its mask, from the folder the page serves pictures from", () => {
    const picture = radarOf("DE_Dust2", "/play/maps/");
    expect(picture?.src).toBe("/play/maps/de_dust2.radar.jpg");
    expect(picture?.mask).toBe("/play/maps/de_dust2.radar-mask.png");
    expect(picture?.unitsPerPixel).toBeGreaterThan(0);
  });

  it("is none for a map without one, or on a page that serves no pictures", () => {
    expect(radarOf("fy_snow", "maps")).toBeUndefined();
    expect(radarOf("de_dust2", undefined)).toBeUndefined();
  });
});
