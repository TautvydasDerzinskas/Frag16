import { describe, expect, it } from "vitest";
import { devMapFileType } from "./devMaps";

describe("the dev pages' map pictures", () => {
  it("serves a map's pictures by their type", () => {
    expect(devMapFileType("de_dust2.radar.jpg")).toBe("image/jpeg");
    expect(devMapFileType("de_dust2.radar-mask.png")).toBe("image/png");
    expect(devMapFileType("cs_italy.backdrop.JPG")).toBe("image/jpeg");
    expect(devMapFileType("war3-race.orc.webp")).toBe("image/webp");
  });

  it("serves nothing else", () => {
    for (const file of ["", ".png", "de_dust2..png", "../de_dust2.png", "maps/de_dust2.png", "de_dust2.bsp", "a.svg"]) {
      expect(devMapFileType(file)).toBeUndefined();
    }
  });
});
