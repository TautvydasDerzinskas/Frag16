import { describe, expect, it } from "vitest";
import { mapCommands, VBO_MAPS } from "./mapSettings";

describe("what a map needs from the engine's settings", () => {
  it.each(["de_dust2_extra", "csgo_mirage", "de_aztec_go", "de_overpass"])("draws %s from vertex buffers", (map) => {
    expect(mapCommands(map)).toEqual(["gl_vbo 1"]);
  });

  it("turns them back off for any other map, so the one before doesn't carry over", () => {
    expect(mapCommands("de_dust2")).toEqual(["gl_vbo 0"]);
    expect(mapCommands("cs_office")).toEqual(["gl_vbo 0"]);
  });

  it("knows a map whatever the case of its name", () => {
    expect(mapCommands("De_Dust2_Extra")).toEqual(["gl_vbo 1"]);
  });

  it("lists each map once, in lower case, as the names are looked up", () => {
    expect(VBO_MAPS.every((map) => map === map.toLowerCase())).toBe(true);
    expect(new Set(VBO_MAPS).size).toBe(VBO_MAPS.length);
  });
});
