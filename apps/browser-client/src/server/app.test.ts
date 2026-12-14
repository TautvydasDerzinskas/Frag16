import { createHash } from "node:crypto";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ListedServer } from "@frag16/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, serverRoute } from "./app";
import { FRESH, KEEP } from "./cache";
import type { RemoteContent } from "./content";
import type { Relay } from "./relay";

const listed = { address: "85.12.34.56:27015", name: "Zombies", country: "LT" } as ListedServer;
let server: Server | undefined;
let base: string;
let ready = true;
const upgrades: string[] = [];
/** The game's files the stand-in content has: a sound, and a texture WAD trimmed for a map. */
let files: string;
const WAD = new TextEncoder().encode("trimmed");

async function start({ origins = ["https://frag16.com"] } = {}) {
  ready = true;
  files = mkdtempSync(join(tmpdir(), "frag16-play-app-"));
  writeFileSync(join(files, "go.wav"), "go");
  upgrades.length = 0;
  const relay = {
    size: 0,
    upgrade: (_req, socket, _head, target, client) => {
      upgrades.push(`${target.host}:${target.port} from ${client}`);
      socket.end("HTTP/1.1 101 Switching Protocols\r\n\r\n");
    },
  } as Pick<Relay, "size" | "upgrade"> as Relay;
  const app = createApp({
    origins,
    site: "https://frag16.com",
    clientIpHeader: "x-real-ip",
    listed: { find: async (address) => (address.host === "85.12.34.56" ? listed : undefined) },
    status: { of: async () => ({ ...listed, map: "zm_ice", players: 4, slots: 20, mode: "zombie" as const }) },
    content: {
      reply: vi.fn(async (_address, path: string) => {
        if (path === "manifest.json") return { kind: "json" as const, body: { map: "zm_ice" } };
        if (path === "files/cstrike/sound/go.wav") return { kind: "file" as const, file: join(files, "go.wav") };
        if (path === "files/cstrike/zm_ice.wad") return { kind: "bytes" as const, data: WAD };
        return { kind: "missing" as const };
      }),
      sweep: async () => [],
    } as RemoteContent,
    relay,
    ready: () => ready,
  });
  const http = createServer(app.request);
  http.on("upgrade", app.upgrade);
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  server = http;
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
}

afterEach(async () => {
  const running = server;
  server = undefined;
  running?.closeAllConnections();
  if (running) await new Promise((resolve) => running.close(resolve));
  if (files) rmSync(files, { recursive: true, force: true });
});

const get = (path: string, origin?: string) =>
  fetch(base + path, { redirect: "manual", headers: origin ? { origin } : {} });

const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");
const PAGE = "https://frag16.com";
const SOUND = "/servers/85.12.34.56:27015/content/files/cstrike/sound/go.wav";

/** Asks to open the game's link at `path`, and gives the status line the service answered with. */
function upgrade(path: string, origin?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = request(base + path, {
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "x-real-ip": "9.9.9.9",
        ...(origin ? { Origin: origin } : {}),
      },
    });
    req.on("upgrade", (res, socket) => {
      socket.destroy();
      resolve(String(res.statusCode));
    });
    req.on("response", (res) => {
      res.resume();
      resolve(String(res.statusCode));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("the service's paths", () => {
  it("name a server by its address, and only by one", () => {
    expect(serverRoute("/servers/85.12.34.56:27015/content/files/cstrike/sound/a%20b.wav")).toEqual({
      address: { host: "85.12.34.56", port: 27015 },
      rest: "content/files/cstrike/sound/a b.wav",
    });
    expect(serverRoute("/servers/example.com:27015/server.json")).toBeUndefined();
    expect(serverRoute("/servers/85.12.34.56:27015/%E0")).toBeUndefined();
  });
});

describe("the service", () => {
  it("sends a visitor at its own address to the site's server list", async () => {
    await start();
    const res = await get("/");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://frag16.com/servers/");
    expect(await (await get("/healthz")).json()).toEqual({ ready: true, links: 0 });
  });

  it("answers for a listed server, readable by the play page's origin alone", async () => {
    await start();
    const ours = await get("/servers/85.12.34.56:27015/server.json", "https://frag16.com");
    expect(ours.status).toBe(200);
    expect(ours.headers.get("access-control-allow-origin")).toBe("https://frag16.com");
    expect(await ours.json()).toMatchObject({ name: "Zombies", map: "zm_ice", players: 4 });
    const theirs = await get("/servers/85.12.34.56:27015/server.json", "https://elsewhere.example");
    expect(theirs.headers.get("access-control-allow-origin")).toBeNull();
    const manifest = await get("/servers/85.12.34.56:27015/content/manifest.json?map=zm_ice", "https://frag16.com");
    expect(await manifest.json()).toEqual({ map: "zm_ice" });
  });

  it("says why there's nothing to join: the server isn't listed, or the game's files aren't in yet", async () => {
    await start();
    const unlisted = await get("/servers/85.12.34.99:27015/server.json");
    expect(unlisted.status).toBe(404);
    expect(await unlisted.json()).toEqual({ error: "frag16.com doesn't list this server right now." });
    ready = false;
    const early = await get("/servers/85.12.34.56:27015/content/manifest.json?map=zm_ice");
    expect(early.status).toBe(503);
    expect((await early.json()).error).toMatch(/getting the game's files ready/);
    expect((await get("/servers/85.12.34.56:27015/other")).status).toBe(404);
  });

  it("lets a shared cache keep a game file that is what its address names, for the play page", async () => {
    await start();
    const sound = await get(`${SOUND}?h=${sha256("go")}`, PAGE);
    expect(sound.headers.get("cache-control")).toBe(KEEP);
    expect(sound.headers.get("access-control-allow-origin")).toBe(PAGE);
    expect(await sound.text()).toBe("go");
    // Asked again, the file is sent from its hash worked out already.
    const again = await get(`${SOUND}?h=${sha256("go")}`, PAGE);
    expect([again.headers.get("cache-control"), again.headers.get("content-length"), await again.text()]).toEqual([
      KEEP,
      "2",
      "go",
    ]);
    const wad = await get(`/servers/85.12.34.56:27015/content/files/cstrike/zm_ice.wad?h=${sha256(WAD)}`, PAGE);
    expect(wad.headers.get("cache-control")).toBe(KEEP);
  });

  it("keeps fresh a file at the wrong hash, a file asked for by anyone else, and a map's file list", async () => {
    await start();
    const wrong = await get(`${SOUND}?h=${sha256("old")}`, PAGE);
    expect([wrong.headers.get("cache-control"), await wrong.text()]).toEqual([FRESH, "go"]);
    expect((await get(`${SOUND}?h=${sha256("go")}`)).headers.get("cache-control")).toBe(FRESH);
    expect((await get(`${SOUND}?h=${sha256("go")}`, "https://elsewhere.example")).headers.get("cache-control")).toBe(
      FRESH,
    );
    const manifest = await get("/servers/85.12.34.56:27015/content/manifest.json?map=zm_ice", PAGE);
    expect(manifest.headers.get("cache-control")).toBe(FRESH);
    const missing = await get("/servers/85.12.34.56:27015/content/files/cstrike/none.wav?h=x", PAGE);
    expect([missing.status, missing.headers.get("cache-control")]).toEqual([404, FRESH]);
  });

  it("sends a server's file replaced since its list was made, but not for keeping under the old hash", async () => {
    await start();
    expect((await get(`${SOUND}?h=${sha256("go")}`, PAGE)).headers.get("cache-control")).toBe(KEEP);
    writeFileSync(join(files, "go.wav.part"), "GO");
    renameSync(join(files, "go.wav.part"), join(files, "go.wav"));
    const stale = await get(`${SOUND}?h=${sha256("go")}`, PAGE);
    expect([stale.headers.get("cache-control"), await stale.text()]).toEqual([FRESH, "GO"]);
  });

  it("keeps nothing for a shared cache when more than one page plays through it", async () => {
    await start({ origins: [PAGE, "http://localhost:4321"] });
    const sound = await get(`${SOUND}?h=${sha256("go")}`, PAGE);
    expect([sound.headers.get("cache-control"), sound.headers.get("access-control-allow-origin")]).toEqual([
      FRESH,
      PAGE,
    ]);
  });

  it("links the play page to a listed server, from the address the proxy names", async () => {
    await start();
    expect(await upgrade("/servers/85.12.34.56:27015/socket", "https://frag16.com")).toBe("101");
    expect(upgrades).toEqual(["85.12.34.56:27015 from 9.9.9.9"]);
  });

  it("links no other page, no unlisted server, and nothing before it's ready", async () => {
    await start();
    expect(await upgrade("/servers/85.12.34.56:27015/socket", "https://elsewhere.example")).toBe("403");
    expect(await upgrade("/servers/85.12.34.56:27015/socket")).toBe("403");
    expect(await upgrade("/servers/85.12.34.99:27015/socket", "https://frag16.com")).toBe("404");
    ready = false;
    expect(await upgrade("/servers/85.12.34.56:27015/socket", "https://frag16.com")).toBe("503");
    expect(upgrades).toEqual([]);
  });
});
