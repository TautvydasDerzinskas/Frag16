import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ContentReply } from "@frag16/content/node";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bsp } from "../../../../packages/content/src/fixtures";
import { contentPath, createRemoteContent, SYNC_EVERY_MS, UNUSED_MS } from "./content";

let root: string;
const at = (...parts: string[]) => join(root, ...parts);
function put(path: string, data: string | Uint8Array): string {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), data);
  return at(path);
}
const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");
const server = { host: "85.12.34.56", port: 27015 };
const sound = "zombie roar";

/** The server's game port: its own files' list and the files. */
function gamePort() {
  return vi.fn(async (url: string) => {
    if (url === "http://85.12.34.56:27015/frag16/files")
      return Response.json({
        version: 1,
        pack: null,
        files: [{ path: "sound/zp/roar.wav", size: sound.length, sha256: sha256(sound) }],
      });
    if (url === "http://85.12.34.56:27015/sound/zp/roar.wav") return new Response(sound);
    return new Response(null, { status: 404 });
  });
}

function content(fetch = gamePort(), now = () => 0) {
  const engine = put("build/xash.wasm", "xash");
  return createRemoteContent({
    data: {
      game: at("game"),
      engine: { xash: engine, filesystem: engine, render: engine, menu: engine, client: engine, server: engine },
      extras: {},
      baseList: put("build/base-files.txt", "cstrike/liblist.gam\n"),
    },
    servers: at("servers"),
    fetch,
    now,
  });
}

const manifest = (map: string) => new URLSearchParams({ map });
const custom = (reply: ContentReply) =>
  reply.kind === "json" ? (reply.body as { custom: { path: string }[] }).custom.map((f) => f.path) : [];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "frag16-play-content-"));
  put("game/cstrike/liblist.gam", 'game "Counter-Strike"');
  put("game/cstrike/maps/de_test.bsp", bsp('{\n"classname" "worldspawn"\n}\n', []));
  put("game/cstrike/dlls/cs.so", "the game's library");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("a listed server's content", () => {
  it("lists a map with the server's own files, fetched from its game port", async () => {
    const files = content();
    const reply = await files.reply(server, "manifest.json", manifest("de_test"));
    expect(custom(reply)).toEqual(["cstrike/sound/zp/roar.wav"]);
    const roar = await files.reply(server, "custom/cstrike/sound/zp/roar.wav", new URLSearchParams());
    expect(roar).toEqual({ kind: "file", file: at("servers", "85.12.34.56_27015", "sound", "zp", "roar.wav") });
  });

  it("asks the server for its files once a minute at most, however many players join", async () => {
    let now = 0;
    const fetch = gamePort();
    const files = content(fetch, () => now);
    const lists = () => fetch.mock.calls.filter(([url]) => url.endsWith("/frag16/files")).length;
    await Promise.all([1, 2, 3].map(() => files.reply(server, "manifest.json", manifest("de_test"))));
    expect(lists()).toBe(1);
    // The sound came once.
    expect(fetch.mock.calls.filter(([url]) => url.endsWith(".wav"))).toHaveLength(1);
    now = SYNC_EVERY_MS;
    await files.reply(server, "manifest.json", manifest("de_test"));
    expect(lists()).toBe(2);
  });

  it("still lists a map when the server's game port doesn't answer", async () => {
    const files = content(vi.fn(async () => new Response(null, { status: 503 })));
    const reply = await files.reply(server, "manifest.json", manifest("de_test"));
    expect(reply.kind).toBe("json");
    expect(custom(reply)).toEqual([]);
    expect((await files.reply(server, "manifest.json", manifest("de_none"))).kind).toBe("missing");
  });

  it("sends none of the game's programs, and nothing outside the content protocol", async () => {
    const files = content();
    const none = new URLSearchParams();
    expect((await files.reply(server, "files/cstrike/liblist.gam", none)).kind).toBe("file");
    expect((await files.reply(server, "files/cstrike/dlls/cs.so", none)).kind).toBe("missing");
    expect((await files.reply(server, "hashes.json", none)).kind).toBe("missing");
    expect(contentPath("files/valve/cl_dlls/client.dll")).toBeUndefined();
    expect(contentPath("files/cstrike/addons/amxmodx/configs/users.ini")).toBeUndefined();
    expect(contentPath("by-hash/abc")).toBeUndefined();
    expect(contentPath("engine/xash.wasm")).toBe("engine/xash.wasm");
  });

  it("forgets the files of a server nobody played in a week", async () => {
    let now = Date.now();
    const files = content(gamePort(), () => now);
    await files.reply(server, "manifest.json", manifest("de_test"));
    expect(await files.sweep()).toEqual([]);
    now += UNUSED_MS + 60_000;
    expect(await files.sweep()).toEqual(["85.12.34.56_27015"]);
    expect(existsSync(at("servers", "85.12.34.56_27015"))).toBe(false);
  });
});
