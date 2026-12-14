import { createSocket, type Socket } from "node:dgram";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createLinkLimits } from "./limits";
import { createRelay, type Relay } from "./relay";

// A game server: answers each datagram with "re:" and the datagram, and counts what it got.
let game: Socket;
let received: Buffer[];
let http: Server;
let relay: Relay;
const sockets: WebSocket[] = [];

async function start(options: Partial<Parameters<typeof createRelay>[0]> = {}, perAddress = 2) {
  received = [];
  game = createSocket("udp4");
  game.on("message", (data, from) => {
    received.push(data);
    game.send(Buffer.concat([Buffer.from("re:"), data]), from.port, from.address);
  });
  await new Promise<void>((resolve) => game.bind(0, "127.0.0.1", resolve));
  const target = { host: "127.0.0.1", port: game.address().port };
  relay = createRelay({ limits: createLinkLimits({ total: 3, perAddress }), ...options });
  http = createServer();
  http.on("upgrade", (req, socket, head) => relay.upgrade(req, socket, head, target, String(req.headers["x-client"])));
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  return `ws://127.0.0.1:${(http.address() as AddressInfo).port}/`;
}

function connect(url: string, client = "player"): Promise<WebSocket> {
  const ws = new WebSocket(url, { headers: { "x-client": client } });
  sockets.push(ws);
  return new Promise((resolve, reject) => {
    ws.once("open", () => resolve(ws));
    ws.once("unexpected-response", (_req, res) => reject(Error(`HTTP ${res.statusCode}`)));
    ws.once("error", reject);
  });
}

const next = (ws: WebSocket) => new Promise<Buffer>((resolve) => ws.once("message", (data) => resolve(data as Buffer)));

afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.terminate();
  relay?.close();
  await new Promise((resolve) => http?.close(resolve));
  game?.close();
});

describe("the game's link", () => {
  it("carries each datagram to the server and each of the server's back, one message apiece", async () => {
    const ws = await connect(await start());
    ws.send(Buffer.from("\xff\xff\xff\xffgetchallenge", "latin1"));
    expect((await next(ws)).toString("latin1")).toBe("re:\xff\xff\xff\xffgetchallenge");
    ws.send(Buffer.from([1, 2, 3]));
    expect([...(await next(ws))]).toEqual([...Buffer.from("re:"), 1, 2, 3]);
    expect(relay.size).toBe(1);
  });

  it("takes only binary messages", async () => {
    const ws = await connect(await start());
    ws.send("text");
    ws.send(Buffer.from([9]));
    await next(ws);
    expect(received).toEqual([Buffer.from([9])]);
  });

  it("holds so many links from one address, and frees a place when one closes", async () => {
    const url = await start();
    const first = await connect(url, "home");
    await connect(url, "home");
    await expect(connect(url, "home")).rejects.toThrow("HTTP 503");
    await connect(url, "school");
    await expect(connect(url, "cafe")).rejects.toThrow("HTTP 503");
    first.close();
    await expect.poll(() => relay.size).toBe(2);
    await connect(url, "cafe");
  });

  it("drops what a link sends faster than a game could", async () => {
    const ws = await connect(await start({ packets: { rate: 1, burst: 5 } }));
    for (let i = 0; i < 50; i++) ws.send(Buffer.from([i]));
    ws.send(Buffer.from("late"));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(received.length).toBe(5);
  });

  it("closes a link that carries nothing", async () => {
    const ws = await connect(await start({ idleMs: 30, pingMs: 20 }));
    await new Promise((resolve) => ws.once("close", resolve));
    await expect.poll(() => relay.size).toBe(0);
  });
});
