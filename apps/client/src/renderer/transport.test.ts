import { describe, expect, it } from "vitest";
import type { ClientApi } from "../shared/api";
import { linkTransport } from "./transport";

/** The preload's game API, with the main process played by the test. */
function fakeGame(open: (address: string) => Promise<number>) {
  const datagram: ((id: number, d: Uint8Array) => void)[] = [];
  const closed: ((id: number, reason: string) => void)[] = [];
  const sent: [number, number[]][] = [];
  /** The size of the buffer behind each datagram sent: what crossing to the preload and the main process copies. */
  const buffers: number[] = [];
  const closes: number[] = [];
  const subscribe =
    <T>(list: T[]) =>
    (callback: T) => {
      list.push(callback);
      return () => void list.splice(list.indexOf(callback), 1);
    };
  const game: ClientApi["game"] = {
    prepare: async () => Promise.reject(Error("unused")),
    onPrepare: () => () => {},
    open,
    send: (id, d) => {
      sent.push([id, [...d]]);
      buffers.push(d.buffer.byteLength);
    },
    close: (id) => void closes.push(id),
    onDatagram: subscribe(datagram),
    onClosed: subscribe(closed),
    allowFullscreen: async () => {},
  };
  return { game, datagram, closed, sent, buffers, closes };
}

describe("the game's transport over the client's UDP links", () => {
  it("sends and takes the datagrams of its own link alone", async () => {
    const fake = fakeGame(async () => 7);
    const transport = linkTransport(fake.game, "203.0.113.5:27015");
    const got: number[][] = [];
    transport.onDatagram((d) => got.push([...new Uint8Array(d)]));
    transport.send(new Uint8Array([0]));
    await transport.ready;
    transport.send(new Uint8Array([1, 2]));
    expect(fake.sent).toEqual([[7, [1, 2]]]);

    const shared = new Uint8Array([9, 9, 3, 4, 9]);
    for (const listener of fake.datagram) {
      listener(8, new Uint8Array([5]));
      listener(7, shared.subarray(2, 4));
    }
    expect(got).toEqual([[3, 4]]);

    transport.close();
    expect(fake.closes).toEqual([7]);
    expect(fake.datagram).toEqual([]);
  });

  it("sends a datagram's own bytes, not the engine's memory it's a view into", async () => {
    const fake = fakeGame(async () => 7);
    const transport = linkTransport(fake.game, "203.0.113.5:27015");
    await transport.ready;
    const memory = new Uint8Array(1 << 20);
    memory.set([4, 5, 6], 100);
    transport.send(memory.subarray(100, 103));
    expect(fake.sent).toEqual([[7, [4, 5, 6]]]);
    expect(fake.buffers).toEqual([3]);
  });

  it("says once why its link failed, and stops listening", async () => {
    const fake = fakeGame(async () => 3);
    const transport = linkTransport(fake.game, "203.0.113.5:27015");
    const reasons: string[] = [];
    transport.onClose((reason) => reasons.push(reason));
    await transport.ready;
    // A copy: a listener stops listening as it hears its own link fail.
    for (const listener of fake.closed.slice()) listener(2, "not ours");
    for (const listener of fake.closed.slice()) listener(3, "The connection to the server failed: EHOSTUNREACH");
    expect(reasons).toEqual(["The connection to the server failed: EHOSTUNREACH"]);
    expect(fake.closed).toEqual([]);
    transport.close();
    expect(fake.closes).toEqual([]);
  });

  it("fails when the link can't open, and closes one that opens after it was closed", async () => {
    const refused = linkTransport(fakeGame(async () => Promise.reject(Error("Get the server ready"))).game, "x");
    await expect(refused.ready).rejects.toThrow("Get the server ready");

    let finish: (id: number) => void = () => {};
    const fake = fakeGame(() => new Promise((resolve) => (finish = resolve)));
    const late = linkTransport(fake.game, "203.0.113.5:27015");
    late.close();
    finish(4);
    await expect(late.ready).rejects.toThrow("closed");
    expect(fake.closes).toEqual([4]);
  });
});
