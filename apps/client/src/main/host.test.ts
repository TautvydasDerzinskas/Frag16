import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Probe } from "./a2s";
import type { GameFilesStatus } from "./game-files";
import { createClientHost, type ClientHostOptions, LOCAL_CONTENT, PROBES_AT_ONCE } from "./host";
import { clientPaths } from "./paths";
import type { syncServerFiles } from "./server-files";

let root: string;
const at = (...parts: string[]) => join(root, ...parts);
function put(path: string, text: string): void {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), text);
}
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "frag16-client-host-"));
  put("build/base-files.txt", "cstrike/liblist.gam\n");
  put("game/cstrike/liblist.gam", 'game "Counter-Strike"');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const answer: Probe = { ping: 31, name: "Dust2 only", map: "de_dust2", players: 3, slots: 20, bots: 0 };
const ready: GameFilesStatus = { game: null, mapPack: true, installing: null, note: null };

function setup(overrides: Partial<ClientHostOptions> = {}) {
  const synced: Parameters<typeof syncServerFiles>[0][] = [];
  const host = createClientHost({
    paths: clientPaths(at("userData")),
    build: { engine: at("build/engine"), client: at("build/client"), baseList: at("build/base-files.txt") },
    gameFiles: { status: () => ({ ...ready, game: { folder: at("game"), from: "steam" } }) },
    list: {
      get: async (refresh) => ({ servers: [], generatedAt: refresh ? 2 : 1 }),
      refreshAt: () => 12_345,
    },
    fetch: async () => new Response(""),
    lookup: async (name) => (name === "play.example.com" ? "198.51.100.7" : Promise.reject(Error("ENOTFOUND"))),
    probe: async () => answer,
    players: async () => [{ name: "ace", score: 4, seconds: 60 }],
    sync: async (options) => {
      synced.push(options);
      mkdirSync(join(options.folder, "sound"), { recursive: true });
      writeFileSync(join(options.folder, "sound", "own.wav"), "own");
      options.onProgress?.({ done: 3, total: 3, files: 1, of: 1 });
      return { kind: "synced", fetched: 1, bytes: 3, pack: null };
    },
    ...overrides,
  });
  return { host, synced };
}

describe("the client host", () => {
  it("gives frag16.com's list with when Refresh may fetch again", async () => {
    const { host } = setup();
    expect(await host.list(false)).toEqual({ servers: [], generatedAt: 1, refreshAt: 12_345 });
    expect((await host.list(true)).generatedAt).toBe(2);
  });

  it("probes only server addresses, a few at a time", async () => {
    let active = 0;
    let most = 0;
    const { host } = setup({
      probe: async (hostName, port) => {
        most = Math.max(most, ++active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
        return port === 27016 ? undefined : { ...answer, name: hostName };
      },
    });
    await expect(host.probe("203.0.113.5:27015;quit")).rejects.toThrow("That isn't a server address.");
    await expect(host.probe(42)).rejects.toThrow("That isn't a server address.");
    expect(await host.probe("203.0.113.5:27016")).toBeNull();
    const all = await Promise.all(Array.from({ length: 40 }, (_, i) => host.probe(`203.0.113.${i + 1}:27015`)));
    expect(all.map((p) => p?.name)).toEqual(Array.from({ length: 40 }, (_, i) => `203.0.113.${i + 1}`));
    expect(most).toBe(PROBES_AT_ONCE);
    expect(await host.players("203.0.113.5")).toEqual([{ name: "ace", score: 4, seconds: 60 }]);
  });

  it("gets a join ready: the address resolved, the server's files fetched, its content served", async () => {
    const { host, synced } = setup();
    const progress: unknown[] = [];
    const prepared = await host.prepare("play.example.com:27016", (p) => progress.push(p));
    expect(prepared).toEqual({
      server: { host: "198.51.100.7", port: 27016 },
      address: "198.51.100.7:27016",
      contentBase: "content/198.51.100.7_27016/",
      probe: answer,
      files: { kind: "synced" },
    });
    expect(synced[0]?.servicePort).toBe("discover");
    expect(synced.map((s) => [s.address, s.folder])).toEqual([
      [{ host: "198.51.100.7", port: 27016 }, at("userData", "servers", "198.51.100.7_27016")],
    ]);
    expect(progress).toEqual([{ done: 3, total: 3, files: 1, of: 1 }]);

    const own = host.content("198.51.100.7_27016")?.reply("custom/cstrike/sound/own.wav", new URLSearchParams());
    expect(own?.kind === "file" && readFileSync(own.file, "utf8")).toBe("own");
    expect(host.content("203.0.113.5_27015")).toBeUndefined();
  });

  it("serves the game data without a server, for the launcher, once there is game data", () => {
    put("game/valve/logos/lambda.bmp", "BM");
    const local = setup().host.content(LOCAL_CONTENT)?.reply("files/valve/logos/lambda.bmp", new URLSearchParams());
    expect(local?.kind === "file" && readFileSync(local.file, "utf8")).toBe("BM");
    expect(setup({ gameFiles: { status: () => ready } }).host.content(LOCAL_CONTENT)).toBeUndefined();
  });

  it("joins without the server's files when they can't be fetched, and says why", async () => {
    const { host } = setup({
      sync: async () => Promise.reject(Error("The server's file sound/a.wav didn't arrive whole.")),
    });
    const prepared = await host.prepare("203.0.113.5:27015");
    expect(prepared.files).toEqual({ kind: "failed", message: "The server's file sound/a.wav didn't arrive whole." });
    expect(host.content("203.0.113.5_27015")).toBeDefined();
  });

  it("gets nothing ready before the game files are here, or for a server it can't find", async () => {
    await expect(setup({ gameFiles: { status: () => ready } }).host.prepare("203.0.113.5:27015")).rejects.toThrow(
      "The game files aren't installed yet.",
    );
    await expect(setup().host.prepare("gone.example.com")).rejects.toThrow(
      "Couldn't find the server gone.example.com.",
    );
  });
});
