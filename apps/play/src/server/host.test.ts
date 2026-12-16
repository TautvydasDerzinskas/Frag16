import { createSocket, type Socket } from "node:dgram";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket as Peer } from "ws";
import type { PlayServer } from "../../../server/src/web/play.ts";
import { createPlayHost, LAYOUT, pageFile } from "./host";

let dir: string;
let running: PlayServer | null;
let http: Server | undefined;
let game: Socket | undefined;

function put(path: string, data: string): void {
  const file = join(dir, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
}

/** The play host behind a web server that mounts it as Frag16 Server's does, at /play/. */
async function serve(): Promise<string> {
  const host = createPlayHost({
    dir: join(dir, "play"),
    game: join(dir, "game"),
    server: join(dir, "server"),
    running: () => running,
  });
  http = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://frag16");
    host.request(req, res, url.pathname.slice("/play/".length), url.searchParams);
  });
  http.on("upgrade", host.upgrade);
  await new Promise<void>((resolve) => http!.listen(0, "127.0.0.1", resolve));
  return `127.0.0.1:${(http.address() as AddressInfo).port}/play/`;
}

/** A game server that answers each datagram with "re:" and the datagram. */
async function echoServer(): Promise<number> {
  game = createSocket("udp4");
  game.on("message", (message, from) =>
    game!.send(Buffer.concat([Buffer.from("re:"), message]), from.port, from.address),
  );
  await new Promise<void>((resolve) => game!.bind(0, "127.0.0.1", resolve));
  return game.address().port;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "play-host-"));
  running = null;
  put("play/page/index.html", "<!doctype html><title>Play</title>");
  put("play/page/play.js", "start()");
  put(`play/${LAYOUT.baseList}`, "# base\ncstrike/liblist.gam\n");
  for (const file of ["xash.wasm", "filesystem_stdio.wasm", "libref_webgl2.wasm", "valve/extras.pk3"])
    put(`play/${LAYOUT.engine}/${file}`, file);
  put("game/cstrike/liblist.gam", "game");
});

afterEach(async () => {
  game?.close();
  game = undefined;
  if (http) {
    http.closeAllConnections();
    await new Promise((resolve) => http!.close(resolve));
    http = undefined;
  }
  rmSync(dir, { recursive: true, force: true });
});

describe("the play page's server side", () => {
  it("serves the page from its folder, and nothing outside it", async () => {
    const base = await serve();
    const page = await fetch(`http://${base}`);
    expect(page.headers.get("content-type")).toMatch(/text\/html/);
    expect(page.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
    expect(await (await fetch(`http://${base}play.js`)).text()).toBe("start()");
    expect((await fetch(`http://${base}..%2fbase-files.txt`)).status).toBe(404);
    expect((await fetch(`http://${base}missing.js`)).status).toBe(404);
    expect(pageFile("/play/page", "../host.cjs")).toBeUndefined();
    put("play/page/maps/de_dust2.backdrop.jpg", "jpeg");
    const picture = await fetch(`http://${base}maps/de_dust2.backdrop.jpg`);
    expect(picture.headers.get("content-type")).toBe("image/jpeg");
    expect(await picture.text()).toBe("jpeg");
    expect(pageFile("/play/page", "")).toBe("/play/page/index.html");
  });

  it("serves the radar's pictures: the map's colours and its mask", async () => {
    const base = await serve();
    put("play/page/maps/de_dust2.radar.jpg", "colours");
    put("play/page/maps/de_dust2.radar-mask.png", "mask");
    const colours = await fetch(`http://${base}maps/de_dust2.radar.jpg`);
    expect(colours.headers.get("content-type")).toBe("image/jpeg");
    const mask = await fetch(`http://${base}maps/de_dust2.radar-mask.png`);
    expect(mask.status).toBe(200);
    expect(mask.headers.get("content-type")).toBe("image/png");
    expect(await mask.text()).toBe("mask");
  });

  it("serves War3FT's race portraits, which are WebP", async () => {
    const base = await serve();
    put("play/page/maps/war3-race.orc.webp", "webp");
    const portrait = await fetch(`http://${base}maps/war3-race.orc.webp`);
    expect(portrait.status).toBe(200);
    expect(portrait.headers.get("content-type")).toBe("image/webp");
    expect(await portrait.text()).toBe("webp");
  });

  it("says which server to join while it is online, and that it isn't otherwise", async () => {
    const base = await serve();
    expect((await fetch(`http://${base}server.json`)).status).toBe(503);
    running = { name: "My server", map: "de_dust2", players: 1, slots: 12, amxx: true, port: 27015 };
    expect(await (await fetch(`http://${base}server.json`)).json()).toEqual(running);
  });

  it("serves the game's content: the engine from its folder, game files from the game data", async () => {
    const base = await serve();
    const engine = await fetch(`http://${base}content/engine/xash.wasm?h=1`);
    expect(engine.headers.get("content-type")).toBe("application/wasm");
    expect(await engine.text()).toBe("xash.wasm");
    expect(await (await fetch(`http://${base}content/files/cstrike/liblist.gam?h=1`)).text()).toBe("game");
    expect((await fetch(`http://${base}content/manifest.json?map=de_none`)).status).toBe(404);
  });

  it("keeps a responsive socket through a long download and terminates it after a missed pong", async () => {
    const base = await serve();
    running = { name: "My server", map: "de_dust2", players: 0, slots: 12, amxx: false, port: 27015 };
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    const ping = vi.spyOn(Peer.prototype, "ping");
    const client = new Peer(`ws://${base}socket`, { autoPong: false });
    try {
      await once(client, "open");
      for (let i = 1; i <= 6; i++) {
        vi.advanceTimersByTime(25000);
        expect(ping).toHaveBeenCalledTimes(i);
        const server = ping.mock.contexts[0];
        if (!(server instanceof Peer)) throw Error("Expected the bridge to ping the browser");
        const pong = once(server, "pong");
        client.pong();
        await pong;
      }
      expect(client.readyState).toBe(Peer.OPEN);
      const closed = once(client, "close");
      vi.advanceTimersByTime(50000);
      await closed;
      expect(client.readyState).toBe(Peer.CLOSED);
    } finally {
      client.terminate();
      ping.mockRestore();
      vi.useRealTimers();
    }
  });

  it("links the game to the server over a WebSocket, passing only the server's datagrams back", async () => {
    const port = await echoServer();
    const base = await serve();
    const refused = new WebSocket(`ws://${base}socket`);
    await new Promise((resolve) => refused.addEventListener("error", resolve));

    running = { name: "My server", map: "de_dust2", players: 0, slots: 12, amxx: false, port };
    const ws = new WebSocket(`ws://${base}socket`);
    ws.binaryType = "arraybuffer";
    const received: string[] = [];
    const next = () =>
      new Promise<string>((resolve) =>
        ws.addEventListener("message", (e: MessageEvent<ArrayBuffer>) => resolve(Buffer.from(e.data).toString()), {
          once: true,
        }),
      );
    await new Promise((resolve) => ws.addEventListener("open", resolve));
    let reply = next();
    ws.send(new TextEncoder().encode("hello"));
    received.push(await reply);

    // The bridge's UDP port is where the server's answers came from; another program sending there is ignored.
    const bridgePort = await new Promise<number>((resolve) => {
      game!.once("message", (_message, from) => resolve(from.port));
      ws.send(new TextEncoder().encode("ping"));
    });
    received.push(await next());
    const stranger = createSocket("udp4");
    await new Promise<void>((resolve) => stranger.send("forged", bridgePort, "127.0.0.1", () => resolve()));
    stranger.close();
    reply = next();
    ws.send(new TextEncoder().encode("again"));
    received.push(await reply);
    ws.close();
    expect(received).toEqual(["re:hello", "re:ping", "re:again"]);
  });
});
