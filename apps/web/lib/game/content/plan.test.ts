import { describe, expect, it } from "vitest";
import { engineModules } from "@frag16/protocol";
import { isMapFile, missingFiles, overall, planJoin } from "./plan";

const h = (c: string) => c.repeat(64);
const manifest = {
  version: 1 as const,
  map: "de_dust2",
  engine: Object.fromEntries(engineModules.map((n, i) => [n, { size: 10 + i, sha256: h(String(i)) }])) as never,
  files: [
    { path: "cstrike/models/v_ak47.mdl", size: 300, sha256: h("a") },
    { path: "cstrike/sound/radio/go.wav", size: 50, sha256: h("b") },
    { path: "cstrike/maps/de_dust2.bsp", size: 2000, sha256: h("c") },
    { path: "valve/halflife.wad", size: 40, sha256: h("d") },
    { path: "cstrike/gfx/env/desup.tga", size: 30, sha256: h("e") },
  ],
  custom: [{ path: "cstrike/sound/frag16/headshot9.wav", size: 70, sha256: h("f") }],
};

describe("a new map for a running engine", () => {
  it("adds only the files it doesn't hold, and no engine modules", () => {
    const written = new Map([
      ["cstrike/models/v_ak47.mdl", h("a")],
      ["cstrike/sound/radio/go.wav", h("b")],
      // The same name with other bytes: another map's trimmed WAD.
      ["valve/halflife.wad", h("9")],
    ]);
    expect(missingFiles(planJoin(manifest, new Set()).items, written).map((i) => i.target)).toEqual([
      { kind: "file", path: "cstrike/maps/de_dust2.bsp" },
      { kind: "file", path: "cstrike/sound/frag16/headshot9.wav" },
      { kind: "file", path: "valve/halflife.wad" },
      { kind: "file", path: "cstrike/gfx/env/desup.tga" },
    ]);
  });
});

describe("join plan", () => {
  it("puts engine modules first, then shared files, then the map and the server's own files", () => {
    const plan = planJoin(manifest, new Set());
    expect(plan.items.map((i) => i.stage)).toEqual([
      ...Array(6).fill("engine"),
      "files",
      "files",
      "map",
      "map",
      "map",
      "map",
    ]);
    expect(plan.items.filter((i) => i.stage === "map").map((i) => i.target)).toEqual([
      { kind: "file", path: "cstrike/maps/de_dust2.bsp" },
      { kind: "file", path: "cstrike/sound/frag16/headshot9.wav" },
      { kind: "file", path: "valve/halflife.wad" },
      { kind: "file", path: "cstrike/gfx/env/desup.tga" },
    ]);
    expect(plan.items.find((i) => i.sha256 === h("f"))?.url).toBe(
      `custom/cstrike/sound/frag16/headshot9.wav?h=${h("f")}`,
    );
  });

  it("counts only uncached bytes as downloads and orders cached files after the rest of their stage", () => {
    const plan = planJoin(manifest, new Set([h("a"), h("0")]));
    expect(plan.bytes.files).toEqual({ total: 350, toFetch: 50 });
    expect(plan.bytes.engine.toFetch).toBe(plan.bytes.engine.total - 10);
    const files = plan.items.filter((i) => i.stage === "files");
    expect(files.map((i) => i.cached)).toEqual([false, true]);
  });

  it("takes the engine and its packs from the page's own build, in place of the content host's", () => {
    const builds = {
      base: "https://frag16.com/play/build/",
      engine: Object.fromEntries(engineModules.map((n, i) => [n, { size: 20 + i, sha256: h(String(i + 1)) }])) as never,
      files: [{ path: "cstrike/extras.pk3", size: 90, sha256: h("9") }],
    };
    const plan = planJoin(
      { ...manifest, files: [...manifest.files, { path: "cstrike/extras.pk3", size: 80, sha256: h("8") }] },
      new Set(),
      builds,
    );
    const engine = plan.items.filter((i) => i.stage === "engine");
    expect(engine.map((i) => i.sha256)).toEqual(engineModules.map((_, i) => h(String(i + 1))).toReversed());
    expect(engine.every((i) => i.base === builds.base)).toBe(true);
    const packs = plan.items.filter((i) => i.target.kind === "file" && i.target.path === "cstrike/extras.pk3");
    expect(packs).toEqual([expect.objectContaining({ sha256: h("9"), base: builds.base, stage: "files" })]);
    expect(packs[0]?.url).toBe(`files/cstrike/extras.pk3?h=${h("9")}`);
    // The game's own files stay with the content host.
    expect(plan.items.find((i) => i.sha256 === h("a"))?.base).toBeUndefined();
  });

  it("tells map files from shared ones", () => {
    expect(isMapFile("cstrike/maps/de_dust2.bsp")).toBe(true);
    expect(isMapFile("cstrike/cs_dust.wad")).toBe(true);
    expect(isMapFile("cstrike/overviews/de_dust2.bmp")).toBe(true);
    expect(isMapFile("cstrike/models/v_ak47.mdl")).toBe(false);
    expect(isMapFile("cstrike/sound/weapons/x.wad")).toBe(false);
  });

  it("weights the stages like the segmented bar", () => {
    expect(overall("engine", 0)).toBe(0);
    expect(overall("engine", 1)).toBeCloseTo(1 / 6);
    expect(overall("files", 0.5)).toBeCloseTo(2.5 / 6);
    expect(overall("connect", 1)).toBe(1);
    expect(overall("map", 7)).toBeCloseTo(5 / 6);
  });
});
