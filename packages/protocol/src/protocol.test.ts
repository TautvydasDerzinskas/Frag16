import { describe, expect, it } from "vitest";
import {
  checkPlayerName,
  ContentManifest,
  contentUrl,
  engineModules,
  GAME_MODES,
  GamePath,
  guestNick,
  ListedServer,
  StatusReply,
} from "./index";

describe("player names", () => {
  it.each(["dust_runner", "[NVX] Mira", "0xDEAD", "a.b-c", "Guest4821"])("accepts %s", (n) =>
    expect(checkPlayerName(n).ok).toBe(true),
  );
  it.each([
    ["ab", "short"],
    ["x".repeat(25), "long"],
    ["bad%name", "format char"],
    ['quote"name', "quote"],
    ["two  spaces", "double space"],
  ])("rejects %s (%s)", (n) => expect(checkPlayerName(n).ok).toBe(false));
  it("trims", () => expect(checkPlayerName("  dust  ")).toEqual({ ok: true, nick: "dust" }));
  it("guest names are Guest + 4 digits", () => {
    expect(guestNick(() => 0)).toBe("Guest1000");
    expect(guestNick(() => 0.99999)).toBe("Guest9999");
  });
});

describe("content manifest", () => {
  const hash = "a".repeat(64);
  const engine = Object.fromEntries(engineModules.map((n) => [n, { size: 1, sha256: hash }]));
  const manifest = (path: string) => ({
    version: 1,
    map: "de_dust2",
    engine,
    files: [{ path, size: 3, sha256: hash }],
  });

  it("accepts game paths under valve/ and cstrike/", () => {
    expect(ContentManifest.parse(manifest("cstrike/sound/frag16/headshot9.wav")).custom).toEqual([]);
    expect(GamePath.safeParse("valve/gfx.wad").success).toBe(true);
    expect(GamePath.safeParse("cstrike/maps/de_dust2.bsp").success).toBe(true);
  });

  it("rejects paths that leave the game folder or name another root", () => {
    for (const bad of [
      "cstrike/../etc/passwd",
      "cstrike/./x",
      "/cstrike/x",
      "cstrike//x",
      "dlls/cs.so",
      "cstrike/.hidden",
      "cstrike\\x",
      "cstrike/x\n",
    ]) {
      expect(GamePath.safeParse(bad).success, bad).toBe(false);
    }
    expect(ContentManifest.safeParse(manifest("cstrike/../../x")).success).toBe(false);
  });

  it("builds content URLs that carry the hash and escape names", () => {
    expect(contentUrl.file({ path: "cstrike/sound/a b.wav", size: 1, sha256: hash })).toBe(
      `files/cstrike/sound/a%20b.wav?h=${hash}`,
    );
    expect(contentUrl.engine("client", hash)).toBe(`engine/client.wasm?h=${hash}`);
  });
});

describe("game modes", () => {
  const reply = (mode?: unknown) => ({
    nonce: "abcdefghijklmnopqrstuvwx",
    name: "Frag16 Classic",
    map: "de_dust2",
    players: 3,
    bots: 1,
    slots: 16,
    version: "0.3.1",
    ...(mode === undefined ? {} : { mode }),
  });

  it("keeps the ids released servers send", () => {
    expect(GAME_MODES).toEqual(["classic", "zombie", "war3", "csdm", "gungame"]);
    for (const mode of GAME_MODES) expect(StatusReply.parse(reply(mode)).mode).toBe(mode);
  });

  it("still takes a status with no mode, or one it doesn't know yet, as unknown", () => {
    expect(StatusReply.parse(reply()).mode).toBe("unknown");
    expect(StatusReply.parse(reply("surf")).mode).toBe("unknown");
    expect(StatusReply.parse(reply(7)).mode).toBe("unknown");
  });

  it("lists only known modes and unknown", () => {
    const listed = {
      ...reply(),
      id: "abcdefghjk",
      address: "203.0.113.7:27015",
      country: null,
      since: 0,
      checkedAt: 0,
    };
    expect(ListedServer.parse({ ...listed, mode: "unknown" }).mode).toBe("unknown");
    expect(ListedServer.safeParse({ ...listed, mode: "surf" }).success).toBe(false);
  });
});
