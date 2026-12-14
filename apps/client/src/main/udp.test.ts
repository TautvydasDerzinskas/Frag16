import dgram from "node:dgram";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { openLink } from "./udp";

const sockets: dgram.Socket[] = [];
afterEach(() => {
  for (const s of sockets.splice(0)) s.close();
});

async function bound(): Promise<{ socket: dgram.Socket; port: number }> {
  const socket = dgram.createSocket("udp4");
  sockets.push(socket);
  await new Promise<void>((resolve) => socket.bind(0, "127.0.0.1", resolve));
  return { socket, port: (socket.address() as AddressInfo).port };
}

const next = (socket: dgram.Socket) =>
  new Promise<{ data: Buffer; port: number }>((resolve) =>
    socket.once("message", (data, from) => resolve({ data, port: from.port })),
  );

describe("the game's link to a server", () => {
  it("carries datagrams both ways, and only the server's come back", async () => {
    const server = await bound();
    const stranger = await bound();
    const got: Uint8Array[] = [];
    const link = await openLink("127.0.0.1", server.port, { onDatagram: (d) => got.push(d), onClose: () => {} });

    const arrived = next(server.socket);
    link.send(new Uint8Array([1, 2, 3]));
    const { data, port } = await arrived;
    expect([...data]).toEqual([1, 2, 3]);

    stranger.socket.send(Buffer.from([9]), port, "127.0.0.1");
    server.socket.send(Buffer.from([4, 5]), port, "127.0.0.1");
    await new Promise((r) => setTimeout(r, 50));
    expect(got.map((d) => [...d])).toEqual([[4, 5]]);
    link.close();
    link.send(new Uint8Array([6]));
  });

  it("opens only to an IPv4 address and a port", async () => {
    await expect(openLink("example.com", 27015, { onDatagram: () => {}, onClose: () => {} })).rejects.toThrow();
    await expect(openLink("127.0.0.1", 0, { onDatagram: () => {}, onClose: () => {} })).rejects.toThrow();
  });
});
