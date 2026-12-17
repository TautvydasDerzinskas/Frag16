import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAP_PICTURES } from "@frag16/protocol/maps";
import { RADAR_PLACEMENTS } from "@frag16/protocol/radar";
import { afterEach, describe, expect, it } from "vitest";
import { PORTRAIT_FILES } from "../../web/lib/game/match/war3Art";
import { copyMapPictures } from "./pictures";

const site = join(import.meta.dirname, "../../site/public/maps");
let dir: string;

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("the play page's map pictures", () => {
  it("copies every picture the manifests name, the radar's and War3FT's race portraits too, from frag16.com's folder", () => {
    dir = mkdtempSync(join(tmpdir(), "play-pictures-"));
    const count = copyMapPictures(site, join(dir, "maps"));
    expect(count).toBe(
      Object.keys(MAP_PICTURES).length * 2 + Object.keys(RADAR_PLACEMENTS).length * 2 + PORTRAIT_FILES.length + 6,
    );
    for (const file of [
      "war3-scoreboard.webp",
      "winter-squad.webp",
      "outbreak-squad.webp",
      "quarantine.webp",
      "switchback.webp",
      "dead-heat.webp",
    ]) {
      expect(existsSync(join(dir, "maps", file))).toBe(true);
    }
    expect(existsSync(join(dir, "maps", "war3-race.orc.webp"))).toBe(true);
    expect(existsSync(join(dir, "maps", "de_dust2.backdrop.jpg"))).toBe(true);
    expect(existsSync(join(dir, "maps", "de_dust2.radar.jpg"))).toBe(true);
    expect(existsSync(join(dir, "maps", "de_dust2.radar-mask.png"))).toBe(true);
    expect(readdirSync(join(dir, "maps"))).toHaveLength(count);
  });

  it("stops the build if a picture is missing", () => {
    dir = mkdtempSync(join(tmpdir(), "play-pictures-"));
    mkdirSync(join(dir, "from"));
    writeFileSync(join(dir, "from", "de_dust2.thumb.jpg"), "");
    const pictures = { de_dust2: { thumb: "de_dust2.thumb.jpg", backdrop: "de_dust2.backdrop.jpg" } };
    expect(() => copyMapPictures(join(dir, "from"), join(dir, "to"), pictures, {}, [])).toThrow(
      /de_dust2\.backdrop\.jpg/,
    );
  });

  it("stops the build if a radar picture's mask is missing", () => {
    dir = mkdtempSync(join(tmpdir(), "play-pictures-"));
    mkdirSync(join(dir, "from"));
    writeFileSync(join(dir, "from", "de_dust2.radar.jpg"), "");
    const radars = { de_dust2: { left: 0, top: 0, unitsPerPixel: 3, width: 1, height: 1 } };
    expect(() => copyMapPictures(join(dir, "from"), join(dir, "to"), {}, radars, [])).toThrow(
      /de_dust2\.radar-mask\.png/,
    );
  });

  it("stops the build if a race portrait is missing", () => {
    dir = mkdtempSync(join(tmpdir(), "play-pictures-"));
    mkdirSync(join(dir, "from"));
    expect(() => copyMapPictures(join(dir, "from"), join(dir, "to"), {}, {}, ["war3-race.orc.webp"])).toThrow(
      /war3-race\.orc\.webp/,
    );
  });
});
