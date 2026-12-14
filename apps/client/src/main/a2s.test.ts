import dgram from "node:dgram";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { inTurns, probe, probePlayers } from "./a2s";

/** A Source-style A2S_INFO answer, as Xash3D sends it. */
function infoPacket(name: string, map: string, players: number, slots: number, bots: number): Buffer {
  return Buffer.concat([
    Buffer.from([0xff, 0xff, 0xff, 0xff, 0x49, 48]),
    Buffer.from(`${name}\0${map}\0cstrike\0Counter-Strike\0`, "utf8"),
    Buffer.from([10, 0, players, slots, bots, 0x64, 0x6c, 0, 1]),
  ]);
}

function playersPacket(list: { name: string; score: number; seconds: number }[]): Buffer {
  const parts = [Buffer.from([0xff, 0xff, 0xff, 0xff, 0x44, list.length])];
  list.forEach((p, i) => {
    const tail = Buffer.alloc(8);
    tail.writeInt32LE(p.score, 0);
    tail.writeFloatLE(p.seconds, 4);
    parts.push(Buffer.from([i]), Buffer.from(p.name + "\0", "utf8"), tail);
  });
  return Buffer.concat(parts);
}

const servers: dgram.Socket[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

/** A game server on loopback that asks for a challenge first, then answers. */
async function gameServer(answer: (request: Buffer) => Buffer | undefined, challenge = true): Promise<number> {
  const server = dgram.createSocket("udp4");
  servers.push(server);
  server.on("message", (request, from) => {
    const challenged = request.subarray(-4).equals(Buffer.from([1, 2, 3, 4]));
    if (challenge && !challenged) {
      server.send(Buffer.from([0xff, 0xff, 0xff, 0xff, 0x41, 1, 2, 3, 4]), from.port, from.address);
      return;
    }
    const reply = answer(request);
    if (reply) server.send(reply, from.port, from.address);
  });
  await new Promise<void>((resolve) => server.bind(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}

describe("asking a server about itself", () => {
  it("reads its name, map, players and bots, and times the answer, through a challenge", async () => {
    const port = await gameServer(() => infoPacket("Dust2 only", "de_dust2", 14, 20, 2));
    const got = await probe("127.0.0.1", port);
    expect(got).toMatchObject({ name: "Dust2 only", map: "de_dust2", players: 14, slots: 20, bots: 2 });
    expect(got!.ping).toBeGreaterThanOrEqual(0);
    expect(got!.ping).toBeLessThan(1000);
  });

  it("reads who's on it", async () => {
    const port = await gameServer(() =>
      playersPacket([
        { name: "Vilkas", score: 24, seconds: 600 },
        { name: "Ruta", score: 19, seconds: 300.5 },
      ]),
    );
    expect(await probePlayers("127.0.0.1", port)).toEqual([
      { name: "Vilkas", score: 24, seconds: 600 },
      { name: "Ruta", score: 19, seconds: 300 },
    ]);
  });

  it("gives up on a server that doesn't answer, or isn't Counter-Strike", async () => {
    const silent = await gameServer(() => undefined, false);
    expect(await probe("127.0.0.1", silent, 150)).toBeUndefined();
    const other = await gameServer(() => Buffer.from("\xff\xff\xff\xffIxhalf-life\0", "latin1"), false);
    expect(await probe("127.0.0.1", other, 150)).toBeUndefined();
  });
});

describe("work in turns", () => {
  it("runs a few at once and keeps the order", async () => {
    let running = 0;
    let most = 0;
    const out = await inTurns([5, 1, 4, 2, 3], 2, async (n) => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, n));
      running--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30]);
    expect(most).toBe(2);
  });
});
