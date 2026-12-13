import { describe, expect, it } from "vitest";
import {
  checkNick,
  checkPlayerName,
  ContentManifest,
  contentUrl,
  engineModules,
  GAME_MODES,
  GamePath,
  guestNick,
  idPattern,
  ListedServer,
  newId,
  RoundUpload,
  StatusReply,
} from "./index";

describe("nicks", () => {
  it.each(["dust_runner", "[NVX] Mira", "0xDEAD", "a.b-c"])("accepts %s", (n) => expect(checkNick(n).ok).toBe(true));
  it.each([
    ["ab", "short"],
    ["x".repeat(25), "long"],
    ["bad%name", "format char"],
    ['quote"name', "quote"],
    ["two  spaces", "double space"],
    ["Guest1234", "reserved"],
    ["ADMIN", "reserved, any case"],
  ])("rejects %s (%s)", (n) => expect(checkNick(n).ok).toBe(false));
  it("trims", () => expect(checkNick("  dust  ")).toEqual({ ok: true, nick: "dust" }));
  it("leaves guest and other reserved words to names typed where there are no accounts", () => {
    expect(checkNick("Guest4821").ok).toBe(false);
    expect(checkPlayerName(" Guest4821 ")).toEqual({ ok: true, nick: "Guest4821" });
    expect(checkPlayerName("ab").ok).toBe(false);
    expect(checkPlayerName('say "hi"').ok).toBe(false);
    expect(checkPlayerName("two  spaces").ok).toBe(false);
  });
  it("guest names are Guest + 4 digits", () => {
    expect(guestNick(() => 0)).toBe("Guest1000");
    expect(guestNick(() => 0.99999)).toBe("Guest9999");
  });
});

describe("ids", () => {
  it("are prefixed base58", () => {
    const id = newId("usr");
    expect(id).toMatch(/^usr_[1-9A-HJ-NP-Za-km-z]{12}$/);
    expect(idPattern("usr").test(id)).toBe(true);
    expect(new Set(Array.from({ length: 1000 }, () => newId("srv"))).size).toBe(1000);
  });
});

const report = (over: Record<string, unknown> = {}) => ({
  serverId: "srv_3kq9x2abcd",
  sessionId: "ses_01JF8Z6Q",
  seq: 41,
  map: "de_dust2",
  round: 12,
  startedAt: "2026-12-12T20:14:03Z",
  endedAt: "2026-12-12T20:16:11Z",
  winner: "CT",
  players: [
    { uid: 7, accountId: "usr_1x8Kq2abcd", team: "CT", k: 2, d: 0, hs: 1, dmg: 214, plant: 0, defuse: 1, alive: true },
  ],
  ...over,
});

describe("round upload", () => {
  it("wraps a single report", () => {
    const r = RoundUpload.parse(report());
    expect(r).toHaveLength(1);
    expect(r[0]!.players[0]!.connId).toBeNull();
  });
  it("accepts arrays", () => expect(RoundUpload.parse([report(), report({ seq: 42 })])).toHaveLength(2));
  it("rejects headshots above kills", () => {
    const bad = report({
      players: [{ uid: 1, team: "T", k: 1, d: 0, hs: 2, dmg: 0, plant: 0, defuse: 0, alive: true }],
    });
    expect(RoundUpload.safeParse(bad).success).toBe(false);
  });
  it("rejects end before start", () =>
    expect(RoundUpload.safeParse(report({ endedAt: "2026-12-12T20:00:00Z" })).success).toBe(false));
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
    expect(GAME_MODES).toEqual(["classic", "zombie", "war3"]);
    for (const mode of GAME_MODES) expect(StatusReply.parse(reply(mode)).mode).toBe(mode);
  });

  it("still takes a status with no mode, or one it doesn't know yet, as unknown", () => {
    expect(StatusReply.parse(reply()).mode).toBe("unknown");
    expect(StatusReply.parse(reply("gungame")).mode).toBe("unknown");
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
    expect(ListedServer.safeParse({ ...listed, mode: "gungame" }).success).toBe(false);
  });
});
