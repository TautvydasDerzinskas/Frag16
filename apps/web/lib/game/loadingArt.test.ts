import { expect, it } from "vitest";
import { loadingArt } from "./loadingArt";
import { progressPercent } from "./content/plan";

it("uses the mode's art in both bundled and hosted picture folders", () => {
  expect(loadingArt("war3", "maps/")).toMatchObject({
    image: "maps/winter-squad.webp",
    frame: "maps/war3-scoreboard.webp",
  });
  expect(loadingArt("zombie", "/maps")).toMatchObject({
    image: "/maps/outbreak-squad.webp",
    frame: "/maps/quarantine.webp",
  });
  expect(loadingArt("gungame", "maps/")).toEqual({
    mode: "gungame",
    name: "GunGame",
    image: "maps/switchback.webp",
    frame: null,
  });
  expect(loadingArt("csdm", "/maps/")).toEqual({
    mode: "csdm",
    name: "CSDM",
    image: "/maps/dead-heat.webp",
    frame: null,
  });
  expect(loadingArt("csdm", undefined)).toBeUndefined();
  expect(loadingArt("gungame", undefined)).toBeUndefined();
  for (const mode of ["unknown", "classic", undefined] as const) expect(loadingArt(mode, "maps")).toBeUndefined();
  expect(loadingArt("war3", undefined)).toBeUndefined();
});

it("counts overlapping downloads, without rounding up to completion early", () => {
  expect(progressPercent({ engine: 0, files: 1, map: 0, connect: 0 })).toBe(50);
  expect(progressPercent({ engine: 1, files: 1, map: 1, connect: 0.99 })).toBe(99);
  expect(progressPercent({ engine: 1, files: 1, map: 1, connect: 1 })).toBe(100);
});
