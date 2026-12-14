import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ContentReply } from "@frag16/content/node";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bsp, wad } from "../../../../packages/content/src/fixtures";
import { createClientContent } from "./content";

let root: string;
const at = (...parts: string[]) => join(root, ...parts);
function put(path: string, data: string | Uint8Array): string {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), data);
  return at(path);
}
const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");
const map = (wads: string) => bsp(`{\n"classname" "worldspawn"\n"wad" "${wads}"\n}\n`, [{ name: "brick" }]);

function data() {
  const engine = put("engine/xash.wasm", "xash");
  return {
    game: at("game"),
    mapPack: at("pack"),
    engine: { xash: engine, filesystem: engine, render: engine, menu: engine, client: engine, server: engine },
    extras: { "cstrike/extras.pk3": put("engine/extras.pk3", "extras") },
    baseList: put("base-files.txt", "# any match\ncstrike/liblist.gam\n"),
  };
}

const json = (reply: ContentReply) => (reply.kind === "json" ? reply.body : undefined) as Record<string, unknown>;
const bytes = (reply: ContentReply) =>
  reply.kind === "file" ? readFileSync(reply.file) : reply.kind === "bytes" ? Buffer.from(reply.data) : undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "frag16-client-content-"));
  put("game/cstrike/liblist.gam", 'game "Counter-Strike"');
  put("game/cstrike/maps/de_test.bsp", map("\\cs\\cstrike\\cs_test.wad"));
  put("game/cstrike/cs_test.wad", wad(["brick", "unused"]));
  put("pack/cstrike/maps/zm_pack.bsp", map(""));
  put("server/cstrike/sound/misc/ultimate.wav", "headshot");
  put("server/cstrike/maps/zm_own.bsp", map(""));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("the client's own content for a join", () => {
  it("lists a stock map from the game data, with the server's own files to load first", () => {
    const content = createClientContent({ ...data(), mapPack: at("pack/cstrike") }).forServer(at("server/cstrike"));
    const manifest = json(content.reply("manifest.json", new URLSearchParams({ map: "de_test" })));
    const files = (manifest.files as { path: string }[]).map((f) => f.path);
    expect(files).toEqual(expect.arrayContaining(["cstrike/maps/de_test.bsp", "cstrike/cs_test.wad"]));
    const custom = (manifest.custom as { path: string }[]).map((f) => f.path);
    expect(custom).toContain("cstrike/sound/misc/ultimate.wav");
  });

  it("finds a map pack's map, and a map only the server has, listed once", () => {
    const content = createClientContent({ ...data(), mapPack: at("pack/cstrike") }).forServer(at("server/cstrike"));
    expect(content.reply("manifest.json", new URLSearchParams({ map: "zm_pack" })).kind).toBe("json");
    const own = json(content.reply("manifest.json", new URLSearchParams({ map: "zm_own" })));
    const all = [...(own.files as { path: string }[]), ...(own.custom as { path: string }[])].map((f) => f.path);
    expect(all.filter((p) => p === "cstrike/maps/zm_own.bsp")).toHaveLength(1);
    expect(content.reply("manifest.json", new URLSearchParams({ map: "de_none" })).kind).toBe("missing");
  });

  it("is a store by hash of every file the maps so far need, trimmed WADs and the engine too", () => {
    const content = createClientContent(data()).forServer(at("server/cstrike"));
    expect(json(content.reply("hashes.json", new URLSearchParams()))).toEqual([]);
    const manifest = json(content.reply("manifest.json", new URLSearchParams({ map: "de_test" })));
    const hashes = json(content.reply("hashes.json", new URLSearchParams())) as unknown as string[];
    const files = [
      ...(manifest.files as { sha256: string; path: string }[]),
      ...(manifest.custom as { sha256: string; path: string }[]),
    ];
    for (const file of files) {
      expect(hashes).toContain(file.sha256);
      expect(sha256(bytes(content.reply(`by-hash/${file.sha256}`, new URLSearchParams()))!)).toBe(file.sha256);
    }
    expect(hashes).toContain(sha256("xash"));
    expect(content.reply(`by-hash/${"0".repeat(64)}`, new URLSearchParams()).kind).toBe("missing");
  });

  it("keeps one content host per server folder", () => {
    const client = createClientContent(data());
    expect(client.forServer(at("server/cstrike"))).toBe(client.forServer(at("server/cstrike")));
    expect(client.forServer(at("other/cstrike"))).not.toBe(client.forServer(at("server/cstrike")));
  });
});
