import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { ListedServer } from "@frag16/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, serverRoute } from "./app";
import type { RemoteContent } from "./content";
import type { Relay } from "./relay";

const listed = { address: "85.12.34.56:27015", name: "Zombies", country: "LT" } as ListedServer;
let server: Server | undefined;
let base: string;
let ready = true;
const upgrades: string[] = [];

async function start() {
  ready = true;
  upgrades.length = 0;
  const relay = {
    size: 0,
    upgrade: (_req, socket, _head, target, client) => {
      upgrades.push(`${target.host}:${target.port} from ${client}`);
      socket.end("HTTP/1.1 101 Switching Protocols\r\n\r\n");
    },
  } as Pick<Relay, "size" | "upgrade"> as Relay;
  const app = createApp({
    origins: ["https://frag16.com"],
    site: "https://frag16.com",
    clientIpHeader: "x-real-ip",
    listed: { find: async (address) => (address.host === "85.12.34.56" ? listed : undefined) },
    status: { of: async () => ({ ...listed, map: "zm_ice", players: 4, slots: 20, mode: "zombie" as const }) },
    content: {
      reply: vi.fn(async (_address, path: string) =>
        path === "manifest.json" ? { kind: "json" as const, body: { map: "zm_ice" } } : { kind: "missing" as const },
      ),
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
});

const get = (path: string, origin?: string) =>
  fetch(base + path, { redirect: "manual", headers: origin ? { origin } : {} });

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
