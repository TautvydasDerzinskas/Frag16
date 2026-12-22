import { createHash } from "node:crypto";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bsp, wad } from "./fixtures";
import { createContentHost, parseFileList, type ContentSources } from "./host";
import { contentReply, contentType } from "./http";
import { enabledPlugins, pluginPrecache } from "./plugins";
import { buildFiles, fetchClient, pinMismatch, type PinnedFile } from "./client";

let root: string;
const at = (...parts: string[]) => join(root, ...parts);
function put(path: string, data: string | Uint8Array): string {
  const file = at(path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
  return file;
}
const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");

const map = (wads: string) => bsp(`{\n"classname" "worldspawn"\n"wad" "${wads}"\n}\n`, [{ name: "brick" }]);

function sources(precache: string[] = []): ContentSources {
  const engine = put("engine/xash.wasm", "xash");
  return {
    game: at("game"),
    server: at("server", "cstrike"),
    engine: { xash: engine, filesystem: engine, render: engine, menu: engine, client: engine, server: engine },
    extras: { "cstrike/extras.pk3": put("engine/extras.pk3", "extras") },
    base: ["cstrike/liblist.gam"],
    precache: () => precache,
  };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "content-host-"));
  put("game/cstrike/liblist.gam", 'game "Counter-Strike"');
  put("game/cstrike/maps/de_test.bsp", map("\\cs\\cstrike\\cs_test.wad"));
  put("game/cstrike/cs_test.wad", wad(["brick", "unused"]));
  put("game/valve/gfx.wad", wad(["conchars"]));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("content host", () => {
  it("lists a map's files with the WADs trimmed to its textures, the extras and the engine", () => {
    const manifest = createContentHost(sources()).manifest("de_test")!;
    const paths = manifest.files.map((f) => f.path);
    expect(paths).toEqual(
      expect.arrayContaining(["cstrike/liblist.gam", "cstrike/maps/de_test.bsp", "cstrike/extras.pk3"]),
    );
    const trimmed = manifest.files.find((f) => f.path === "cstrike/cs_test.wad")!;
    expect(trimmed.size).toBeLessThan(readFileSync(at("game/cstrike/cs_test.wad")).length);
    expect(manifest.engine.xash).toEqual({ size: 4, sha256: sha256("xash") });
  });

  it("knows no map that isn't in the game data, nor a name that isn't a map's", () => {
    const host = createContentHost(sources());
    expect(host.manifest("de_none")).toBeUndefined();
    expect(host.manifest("../cstrike/maps/de_test")).toBeUndefined();
  });

  it("finds game data that arrives after it started, as a first-run download does", () => {
    const host = createContentHost(sources());
    expect(host.manifest("de_new")).toBeUndefined();
    put("game/cstrike/maps/de_new.bsp", map("cs_test.wad"));
    expect(host.manifest("de_new")?.map).toBe("de_new");
  });

  it("serves the trimmed WAD by the hash its manifest gave it", () => {
    const host = createContentHost(sources());
    const trimmed = host.manifest("de_test")!.files.find((f) => f.path === "cstrike/cs_test.wad")!;
    expect(sha256(host.trimmedWad(trimmed.sha256)!)).toBe(trimmed.sha256);
    expect(host.trimmedWad(sha256("other"))).toBeUndefined();
  });

  it("finds game files whatever their case, and extras, but nothing outside the game folders", () => {
    put("game/cstrike/Sound/Radio/GO.wav", "go");
    const host = createContentHost(sources());
    expect(host.gameFile("cstrike/sound/radio/go.wav")).toBe(at("game/cstrike/Sound/Radio/GO.wav"));
    expect(host.gameFile("cstrike/extras.pk3")).toBe(at("engine/extras.pk3"));
    expect(host.gameFile("cstrike/../../engine/xash.wasm")).toBeUndefined();
    expect(host.gameFile("other/file.txt")).toBeUndefined();
  });

  it("shows clients the server's own models and sounds, and plugin files, never its configs or libraries", () => {
    put("server/cstrike/sound/zombie/infect.wav", "infect");
    put("server/cstrike/addons/amxmodx/configs/plugins.ini", "admin.amxx");
    put("server/cstrike/dlls/cs.so", "library");
    put("server/cstrike/models/player/zombie/zombie.mdl", "model");
    put("server/cstrike/sprites/frag16_smoke.spr", "sprite");
    put("server/cstrike/gfx/env/zombie.xyz", "plugin file");
    const host = createContentHost(sources(["gfx/env/zombie.xyz"]));
    expect(host.serverFile("cstrike/sound/zombie/infect.wav")).toBe(at("server/cstrike/sound/zombie/infect.wav"));
    expect(host.serverFile("cstrike/sprites/frag16_smoke.spr")).toBe(at("server/cstrike/sprites/frag16_smoke.spr"));
    expect(host.serverFile("cstrike/gfx/env/zombie.xyz")).toBe(at("server/cstrike/gfx/env/zombie.xyz"));
    expect(host.serverFile("cstrike/addons/amxmodx/configs/plugins.ini")).toBeUndefined();
    expect(host.serverFile("cstrike/dlls/cs.so")).toBeUndefined();
    expect(host.serverFile("cstrike/sound/../dlls/cs.so")).toBeUndefined();
    const custom = host.manifest("de_test")!.custom.map((f) => f.path);
    expect(custom).toEqual(
      expect.arrayContaining([
        "cstrike/sound/zombie/infect.wav",
        "cstrike/models/player/zombie/zombie.mdl",
        "cstrike/sprites/frag16_smoke.spr",
      ]),
    );
    expect(custom).not.toContain("cstrike/dlls/cs.so");
  });

  it("sends a map pack's map with its own files, and no other pack map's files with any map", () => {
    const zombie = bsp(
      '{\n"classname" "worldspawn"\n"wad" "zm_test.wad"\n"skyname" "night"\n}\n' +
        '{\n"classname" "ambient_generic"\n"message" "zm/wind.wav"\n}\n',
      [{ name: "brick" }],
    );
    put("pack/maps/zm_test.bsp", zombie);
    put("pack/zm_test.wad", wad(["brick", "unused"]));
    put("pack/gfx/env/nightup.tga", "sky");
    put("pack/sound/zm/wind.wav", "wind");
    put("pack/sound/gg/music.wav", "music");
    put("game/cstrike/sound/radio/go.wav", "go");
    const host = createContentHost({ ...sources(), pack: at("pack") });

    const paths = host.manifest("zm_test")!.files.map((f) => f.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "cstrike/maps/zm_test.bsp",
        "cstrike/zm_test.wad",
        "cstrike/gfx/env/nightup.tga",
        "cstrike/sound/zm/wind.wav",
        "cstrike/sound/radio/go.wav",
      ]),
    );
    expect(paths).not.toContain("cstrike/sound/gg/music.wav");
    const stock = host.manifest("de_test")!.files.map((f) => f.path);
    expect(stock.filter((path) => path.includes("zm") || path.includes("gg"))).toEqual([]);
    expect(host.gameFile("cstrike/maps/zm_test.bsp")).toBe(at("pack/maps/zm_test.bsp"));
    expect(host.gameFile("cstrike/sound/zm/wind.wav")).toBe(at("pack/sound/zm/wind.wav"));
  });

  it("doesn't take the pack's files in the server's folder for the server's own", () => {
    put("pack/sound/gg/music.wav", "music");
    put("server/cstrike/sound/gg/own.wav", "own");
    linkSync(at("pack/sound/gg/music.wav"), at("server/cstrike/sound/gg/music.wav"));
    const host = createContentHost({ ...sources(), pack: at("pack") });
    const custom = host.manifest("de_test")!.custom.map((f) => f.path);
    expect(custom).toContain("cstrike/sound/gg/own.wav");
    expect(custom).not.toContain("cstrike/sound/gg/music.wav");
  });

  it("takes a map pack's file over the game's of the same name, as the server's engine does", () => {
    put("pack/cs_test.wad", wad(["brick"]));
    const host = createContentHost({ ...sources(), pack: at("pack") });
    expect(host.gameFile("cstrike/cs_test.wad")).toBe(at("pack/cs_test.wad"));
    const trimmed = host.manifest("de_test")!.files.find((f) => f.path === "cstrike/cs_test.wad")!;
    expect(sha256(host.trimmedWad(trimmed.sha256)!)).toBe(trimmed.sha256);
  });

  it("takes each pack's files over those of the packs after it, in any case, as the game client lists them", () => {
    put("own/sound/zm/Wind.wav", "the server's own");
    put("own/maps/zm_own.bsp", readFileSync(at("game/cstrike/maps/de_test.bsp")));
    put("pack/sound/zm/wind.wav", "the pack's");
    put("pack/sound/zm/rain.wav", "rain");
    const host = createContentHost({ ...sources(), pack: [at("own"), at("pack")] });
    expect(host.gameFile("cstrike/sound/zm/wind.wav")).toBe(at("own/sound/zm/Wind.wav"));
    expect(host.gameFile("cstrike/sound/zm/rain.wav")).toBe(at("pack/sound/zm/rain.wav"));
    // A map only the server has gets a manifest, as a pack's does.
    expect(host.manifest("zm_own")?.files.some((f) => f.path === "cstrike/maps/zm_own.bsp")).toBe(true);
  });

  it("names the engine's modules and nothing else", () => {
    const host = createContentHost(sources());
    expect(host.engineFile("xash")).toBe(at("engine/xash.wasm"));
    expect(host.engineFile("constructor")).toBeUndefined();
    expect(host.engineFile("../xash")).toBeUndefined();
  });
});

describe("content requests", () => {
  it("answers each part of the content protocol", () => {
    put("game/cstrike/sound/radio/go.wav", "go");
    put("server/cstrike/sound/custom.wav", "custom");
    const host = createContentHost(sources());
    const query = (text = "") => new URLSearchParams(text);
    const reply = contentReply(host, "manifest.json", query("map=de_test"));
    expect(reply.kind).toBe("json");
    const wad = (reply as { body: { files: { path: string; sha256: string }[] } }).body.files.find(
      (f) => f.path === "cstrike/cs_test.wad",
    )!;
    expect(contentReply(host, "manifest.json", query("map=de_none"))).toEqual({ kind: "missing" });
    expect(contentReply(host, "engine/xash.wasm", query())).toEqual({ kind: "file", file: at("engine/xash.wasm") });
    expect(contentReply(host, "files/cstrike/sound/radio/go.wav", query("h=x"))).toEqual({
      kind: "file",
      file: at("game/cstrike/sound/radio/go.wav"),
    });
    expect(contentReply(host, "files/cstrike/cs_test.wad", query(`h=${wad.sha256}`)).kind).toBe("bytes");
    expect(contentReply(host, "custom/cstrike/sound/custom.wav", query())).toEqual({
      kind: "file",
      file: at("server/cstrike/sound/custom.wav"),
    });
    for (const path of ["engine", "engine/", "files/", "other/cstrike/liblist.gam", "custom/cstrike/../x.wav"])
      expect(contentReply(host, path, query())).toEqual({ kind: "missing" });
  });

  it("sends the engine's modules as WebAssembly and every other file as bytes", () => {
    expect(contentType("/data/engine/xash.wasm")).toBe("application/wasm");
    expect(contentType("/data/game/cstrike/maps/de_dust2.bsp")).toBe("application/octet-stream");
    expect(contentType("/data/game/cstrike/liblist")).toBe("application/octet-stream");
  });
});

describe("plugin files", () => {
  it("turns on the plugins plugins.ini names and modes with a plugin list of their own", () => {
    const configs = [
      "plugins.ini",
      "plugins-zombie_plague.ini",
      "modules.ini",
      "zombieplague.cfg",
      "zp_extraitems.ini",
    ];
    expect([...enabledPlugins("ultimate_sounds.amxx\r\nstatsx.amxx\n\n", configs)]).toEqual([
      "ultimate_sounds",
      "statsx",
      "zombie_plague",
    ]);
    expect([...enabledPlugins("war3ft.amxx", ["plugins.ini", "modules.ini"])]).toEqual(["war3ft"]);
  });

  it("lists what the server's enabled plugins precache, and nothing without AMX Mod X", () => {
    const catalog = [
      { id: "war3ft", precache: ["sound/war3ft/levelup.wav"] },
      { id: "zombie_plague", precache: ["models/zombie.mdl"] },
      { id: "statsx" },
    ];
    const server = at("server", "cstrike");
    expect(pluginPrecache(server, catalog)).toEqual([]);
    put("server/cstrike/addons/amxmodx/configs/plugins.ini", "statsx.amxx\nwar3ft.amxx\n");
    expect(pluginPrecache(server, catalog)).toEqual(["sound/war3ft/levelup.wav"]);
  });
});

describe("file lists", () => {
  it("skips blank lines and comments", () => {
    expect(parseFileList("# base files\ncstrike/a.wav\r\n\ncstrike/b.wav\n")).toEqual([
      "cstrike/a.wav",
      "cstrike/b.wav",
    ]);
  });
});

describe("engine and client files", () => {
  it("are found in the engine package's folder and the client build's", () => {
    const { engine, extras } = buildFiles({ engine: "/engine", client: "/client" });
    expect(engine).toEqual({
      xash: "/engine/xash.wasm",
      filesystem: "/engine/filesystem_stdio.wasm",
      render: "/engine/libref_webgl2.wasm",
      menu: "/client/cl_dlls/menu_emscripten_wasm32.wasm",
      client: "/client/cl_dlls/client_emscripten_wasm32.wasm",
      server: "/client/dlls/cs_emscripten_wasm32.wasm",
    });
    expect(extras).toEqual({
      "valve/extras.pk3": "/engine/valve/extras.pk3",
      "cstrike/extras.pk3": "/client/extras.pk3",
    });
  });
});

describe("client download", () => {
  const data = new TextEncoder().encode("client");
  const pins: PinnedFile[] = [{ path: "cl_dlls/client.wasm", size: data.length, sha256: sha256(data) }];

  it("names what differs from a pin", () => {
    expect(pinMismatch(pins[0]!, data)).toBeUndefined();
    expect(pinMismatch(pins[0]!, new TextEncoder().encode("other!"))).toMatch(/sha256 .*, expected/);
    expect(pinMismatch(pins[0]!, new Uint8Array(1))).toMatch(/1 bytes, expected 6/);
  });

  it("downloads what is missing, keeps what matches, and refuses bytes that aren't pinned", async () => {
    const dir = at("vendor");
    const asked: string[] = [];
    const download = async (path: string) => (asked.push(path), data);
    await fetchClient(dir, { pins, download });
    expect(readFileSync(join(dir, "cl_dlls/client.wasm"))).toEqual(Buffer.from(data));
    await fetchClient(dir, { pins, download });
    expect(asked).toEqual(["cl_dlls/client.wasm"]);

    const wrong = at("wrong");
    await expect(fetchClient(wrong, { pins, download: async () => new Uint8Array(6) })).rejects.toThrow(/pinned/);
    expect(existsSync(join(wrong, "cl_dlls/client.wasm"))).toBe(false);
  });
});
