import { afterEach, describe, expect, it, vi } from "vitest";
import { openTransport } from "./open";

const ticket = "1800000000000." + "b".repeat(64);
const endpoint = { gamePort: 27016, servicePort: 28000, fingerprints: ["a".repeat(64)], ticket };
const target = { kind: "host", url: "https://frag16.mylan:3210/servers/2/play/connect" } as const;
afterEach(() => vi.unstubAllGlobals());

describe("game transports", () => {
  it("uses the page's link for the public site and native UDP", () => {
    const link = { ready: Promise.resolve(), send: vi.fn(), onDatagram: vi.fn(), onClose: vi.fn(), close: vi.fn() };
    expect(openTransport({ kind: "link", open: () => link })).toBe(link);
  });

  it.each([
    [target.url, "frag16.mylan"],
    ["http://localhost:3210/servers/2/play/connect", "127.0.0.1"],
  ])("pins the shared UDP listener from %s at join time without requesting file streams", async (url, host) => {
    const get = vi.fn(async () => Response.json({ ...endpoint, host: "evil.example" }));
    const opened = vi.fn();
    const close = vi.fn();
    const echo = new TransformStream<Uint8Array, Uint8Array>();
    vi.stubGlobal("fetch", get);
    vi.stubGlobal(
      "WebTransport",
      class {
        constructor(...args: unknown[]) {
          opened(...args);
        }
        datagrams = echo;
        closed = new Promise<void>(() => {});
        ready = Promise.resolve();
        close = close;
      },
    );
    const link = openTransport({ ...target, url });
    const deliver = vi.fn();
    link.onDatagram(deliver);
    expect(link.fetchContent).toBeUndefined();
    expect(get).not.toHaveBeenCalled();
    await Promise.all([link.ready, link.ready]);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(
      new URL(url),
      expect.objectContaining({ method: "POST", cache: "no-store", redirect: "error", referrerPolicy: "origin" }),
    );
    expect(opened).toHaveBeenCalledWith(`https://${host}:28000/servers/27016/play/${ticket}`, {
      requireUnreliable: true,
      serverCertificateHashes: [{ algorithm: "sha-256", value: new Uint8Array(32).fill(170) }],
    });
    const packet = new Uint8Array(2001).fill(7);
    link.send(packet);
    await vi.waitFor(() => expect(deliver).toHaveBeenCalledWith(packet.buffer));
    link.close();
    expect(close).toHaveBeenCalledOnce();
  });

  it.each([{ ticket: "../other" }, { fingerprints: [] }, { servicePort: 65536 }, { gamePort: 0 }])(
    "rejects malformed connection data %j",
    async (bad) => {
      vi.stubGlobal("fetch", async () => Response.json({ ...endpoint, ...bad }));
      const open = vi.fn();
      vi.stubGlobal("WebTransport", open);
      await expect(openTransport(target).ready).rejects.toThrow();
      expect(open).not.toHaveBeenCalled();
    },
  );

  it("identifies the UDP port when WebTransport fails without falling back to another protocol", async () => {
    vi.stubGlobal("fetch", async () => Response.json(endpoint));
    const socket = vi.fn();
    vi.stubGlobal("WebSocket", socket);
    vi.stubGlobal(
      "WebTransport",
      class {
        ready = Promise.reject(Error("unreachable"));
        closed = new Promise<void>(() => {});
        close() {}
      },
    );
    const link = openTransport(target);
    await expect(link.ready).rejects.toThrow("UDP port 28000 is open on frag16.mylan");
    expect(socket).not.toHaveBeenCalled();
  });

  it("never opens a session if the player leaves during ticket acquisition", async () => {
    vi.stubGlobal("fetch", async () => Response.json(endpoint));
    const open = vi.fn();
    vi.stubGlobal("WebTransport", open);
    const link = openTransport(target);
    const pending = link.ready;
    link.close();
    await expect(pending).rejects.toThrow();
    expect(open).not.toHaveBeenCalled();
  });
});
