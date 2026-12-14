import { describe, expect, it } from "vitest";
import {
  baseListFromLog,
  entityResources,
  externalTextures,
  indexFiles,
  readMapInfo,
  readWad,
  resolve,
  modelTextureFile,
  resolvePrecache,
  selectMapFiles,
  trimWad,
} from "./index";
import { bsp, wad } from "./fixtures";

const world = `{
"classname" "worldspawn"
"wad" "\\sierra\\half-life\\valve\\halflife.wad;\\cs\\cstrike\\cs_dust.wad;decals.wad"
"skyname" "Des"
}
{
"classname" "ambient_generic"
"message" "ambience/wind1.wav"
}
{
"classname" "env_sprite"
"model" "sprites/glow01.spr"
}
{
"classname" "func_wall"
"model" "*3"
}`;

describe("BSP", () => {
  const map = bsp(world, [{ name: "DUST_FLOOR" }, { name: "+0LIGHT" }, { name: "SKY", embedded: true }]);

  it("reads the WADs, sky and external textures", () => {
    expect(readMapInfo(map)).toEqual({ wads: ["halflife.wad", "cs_dust.wad", "decals.wad"], sky: "des" });
    expect(externalTextures(map)).toEqual(["dust_floor", "+0light"]);
  });

  it("lists the models, sprites and sounds entities name, but not brush models", () => {
    expect(entityResources(map)).toEqual(["sound/ambience/wind1.wav", "sprites/glow01.spr"]);
  });

  it("rejects other formats", () => {
    expect(() => readMapInfo(new Uint8Array(200))).toThrow(/version/);
  });
});

describe("WAD trimming", () => {
  const source = wad(["DUST_FLOOR", "+0LIGHT", "+1LIGHT", "+ALIGHT", "UNUSED", "-0TILE", "-1TILE"]);

  it("keeps the named textures, their animation families and their original names", () => {
    const { data, kept } = trimWad(source, ["dust_floor", "+0light", "-1tile"]);
    expect(kept).toEqual(["dust_floor", "+0light", "+1light", "+alight", "-0tile", "-1tile"]);
    const lumps = readWad(data);
    expect(lumps.map((l) => l.name)).toEqual(kept);
    // Each lump's bytes come across unchanged.
    expect([...data.subarray(lumps[0]!.offset, lumps[0]!.offset + 8)]).toEqual(Array(8).fill(1));
    expect([...data.subarray(lumps[1]!.offset, lumps[1]!.offset + 8)]).toEqual(Array(8).fill(2));
    expect(new TextDecoder().decode(data.subarray(lumps[0]!.entry + 16, lumps[0]!.entry + 26))).toBe("DUST_FLOOR");
    expect(data.length).toBeLessThan(source.length);
  });

  it("rejects broken directories", () => {
    const broken = source.slice();
    new DataView(broken.buffer).setInt32(8, broken.length, true);
    expect(() => readWad(broken)).toThrow(/out of range/);
  });
});

describe("map file selection", () => {
  const index = indexFiles(
    [
      "valve/halflife.wad",
      "valve/decals.wad",
      "valve/gfx.wad",
      "cstrike/cs_dust.wad",
      "cstrike/decals.wad",
      "cstrike/maps/de_dust2.bsp",
      "cstrike/maps/de_dust2.res",
      "cstrike/maps/de_dust2.txt",
      "cstrike/maps/de_inferno.bsp",
      "cstrike/overviews/de_dust2.bmp",
      "cstrike/gfx/env/desup.tga",
      "cstrike/gfx/env/desdn.tga",
      "valve/sound/ambience/wind1.wav",
      "cstrike/sound/radio/go.wav",
      "valve/sprites/glow01.spr",
      "cstrike/models/player/gign/gign.mdl",
      "valve/models/scientist.mdl",
      "valve/models/scientistt.mdl",
      "cstrike/sprites/custom.spr",
      "valve/sound/scientist/hello.wav",
    ].map((path) => ({ path, size: 1 })),
  );
  const context = {
    map: "de_dust2",
    wads: ["halflife.wad", "cs_dust.wad", "decals.wad"],
    sky: "des",
    textures: ["dust_floor"],
    entityResources: ["sound/ambience/wind1.wav", "sprites/glow01.spr"],
    hostages: true,
    vip: false,
    resFile: ["// custom", "sprites/custom.spr", "../../etc/passwd"],
  };
  const selection = selectMapFiles(index, context, ["cstrike/models/player/gign/gign.mdl", "cstrike/missing.mdl"]);

  it("ships the map, its sky, overview, entity and custom resources, all CS sounds and the base list", () => {
    expect(selection.files).toEqual([
      "cstrike/decals.wad",
      "cstrike/gfx/env/desdn.tga",
      "cstrike/gfx/env/desup.tga",
      "cstrike/maps/de_dust2.bsp",
      "cstrike/maps/de_dust2.res",
      "cstrike/maps/de_dust2.txt",
      "cstrike/models/player/gign/gign.mdl",
      "cstrike/overviews/de_dust2.bmp",
      "cstrike/sound/radio/go.wav",
      "cstrike/sprites/custom.spr",
      "valve/decals.wad",
      "valve/gfx.wad",
      "valve/models/scientist.mdl",
      "valve/models/scientistt.mdl",
      "valve/sound/ambience/wind1.wav",
      "valve/sprites/glow01.spr",
    ]);
  });

  it("trims texture WADs and leaves other maps and unused base-game content out", () => {
    expect(selection.trim).toEqual([
      { path: "valve/halflife.wad", textures: ["dust_floor"] },
      { path: "cstrike/cs_dust.wad", textures: ["dust_floor"] },
    ]);
    expect(selection.files).not.toContain("cstrike/maps/de_inferno.bsp");
    expect(selection.files).not.toContain("valve/sound/scientist/hello.wav");
  });

  it("resolves in the mod first and never outside the game folders", () => {
    expect(resolve(index, "decals.wad")).toBe("cstrike/decals.wad");
    expect(resolve(index, "../valve/gfx.wad")).toBeUndefined();
  });

  it("finds the files a plugin precaches in the game data, and reports the server's own", () => {
    expect(resolvePrecache(index, ["sprites/glow01.spr", "sprites/custom.spr", "wc3.css", "../x.spr"])).toEqual({
      files: ["valve/sprites/glow01.spr", "cstrike/sprites/custom.spr"],
      missing: ["wc3.css", "../x.spr"],
    });
  });

  it("ships a model's texture file with it, from the game data or as the server's own", () => {
    // The game data's hostage keeps its skins in scientistt.mdl; gign.mdl keeps its own inside.
    expect(resolvePrecache(index, ["models/scientist.mdl", "models/player/gign/gign.mdl"])).toEqual({
      files: ["valve/models/scientist.mdl", "valve/models/scientistt.mdl", "cstrike/models/player/gign/gign.mdl"],
      missing: [],
    });
    // A plugin's own model may have one too: the host ships it if the server has it.
    expect(resolvePrecache(index, ["models/zombie.mdl"]).missing).toEqual(["models/zombie.mdl", "models/zombieT.mdl"]);
    expect(modelTextureFile("models/Scientist.MDL")).toBe("models/ScientistT.mdl");
    expect(modelTextureFile("sprites/glow01.spr")).toBeUndefined();
  });

  it("builds the base list from a file-open log", () => {
    expect(
      baseListFromLog([
        "/rodir/cstrike/models/v_ak47.mdl",
        "/rodir/cstrike/maps/de_dust2.bsp",
        "/rodir/valve/halflife.wad",
        "/rodir/cstrike/sound/radio/go.wav",
        "/rodir/cstrike/.fontcache/x.bmp",
        "/rodir/cstrike/.fontcache",
        "/rodir/cstrike/.xash_id",
        "/dev/tty",
        "engine.log",
        "/rodir/cstrike",
        "/rodir/valve/sprites/a.spr",
        "/rodir/cstrike/gfx/env/desup.tga",
      ]),
    ).toEqual(["cstrike/models/v_ak47.mdl", "valve/sprites/a.spr"]);
  });
});
