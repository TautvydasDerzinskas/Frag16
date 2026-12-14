import dgram from "node:dgram";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createLinks, MAX_LINKS } from "./links";
import type { openLink } from "./udp";

const sockets: dgram.Socket[] = [];
afterEach(() => {
  for (const s of sockets.splice(0)) s.close();
});

async function server(): Promise<{ socket: dgram.Socket; port: number }> {
  const socket = dgram.createSocket("udp4");
  sockets.push(socket);
  await new Promise<void>((resolve) => socket.bind(0, "127.0.0.1", resolve));
  return { socket, port: (socket.address() as AddressInfo).port };
}

describe("a window's links to game servers", () => {
  it("go only to a server the player got ready to join, and bring its datagrams back by number", async () => {
    const { socket, port } = await server();
    const got: [number, number[]][] = [];
    const links = createLinks({ datagram: (id, d) => got.push([id, [...d]]), closed: () => {} });
    const address = { host: "127.0.0.1", port };

    await expect(links.open(address)).rejects.toThrow("Get the server ready before joining it.");
    links.allow(address);
    const id = await links.open(address);

    const from = new Promise<number>((resolve) =>
      socket.once("message", (data, info) => {
        expect([...data]).toEqual([7]);
        resolve(info.port);
      }),
    );
    links.send(id, new Uint8Array([7]));
    socket.send(Buffer.from([8, 9]), await from, "127.0.0.1");
    await new Promise((r) => setTimeout(r, 50));
    expect(got).toEqual([[id, [8, 9]]]);

    // A page that goes closes its links; the next page may open one to the same server.
    links.closeAll();
    expect(links.size).toBe(0);
    links.close(await links.open(address));
    await expect(links.open({ host: "127.0.0.1", port: port + 1 })).rejects.toThrow("Get the server ready");
  });

  it("are few, and one that fails says so once and is gone", async () => {
    const closed: [number, string][] = [];
    const fail: ((reason: string) => void)[] = [];
    const open: typeof openLink = async (_host, _port, events) => {
      fail.push(events.onClose);
      return { send: () => {}, close: () => {} };
    };
    const links = createLinks({ datagram: () => {}, closed: (id, reason) => closed.push([id, reason]) }, open);
    const address = { host: "203.0.113.5", port: 27015 };
    links.allow(address);
    const ids = [];
    for (let i = 0; i < MAX_LINKS; i++) ids.push(await links.open(address));
    await expect(links.open(address)).rejects.toThrow("Too many");

    fail[0]!("The connection to the server failed: ECONNREFUSED");
    fail[0]!("again");
    expect(closed).toEqual([[ids[0], "The connection to the server failed: ECONNREFUSED"]]);
    expect(links.size).toBe(MAX_LINKS - 1);
    links.close(ids[1]!);
    expect(links.size).toBe(MAX_LINKS - 2);
  });
});
