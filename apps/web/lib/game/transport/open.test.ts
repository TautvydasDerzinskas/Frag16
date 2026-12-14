import { afterEach, describe, expect, it, vi } from "vitest";
import { openTransport } from "./open";
import { socketBridge } from "./socketBridge";

/** A WebSocket that opens or fails when the test says. */
class FakeSocket extends EventTarget {
  static readonly OPEN = 1;
  static last: FakeSocket | undefined;
  readyState = 0;
  binaryType = "blob";
  sent: Uint8Array[] = [];
  constructor(readonly url: string) {
    super();
    FakeSocket.last = this;
  }
  send(data: Uint8Array) {
    this.sent.push(data);
  }
  close() {}
  open() {
    this.readyState = FakeSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }
  fail() {
    this.dispatchEvent(new Event("error"));
  }
}

afterEach(() => vi.unstubAllGlobals());

describe("bridge transports", () => {
  it("say what to check when the bridge can't be reached", async () => {
    vi.stubGlobal("WebSocket", FakeSocket);
    const served = openTransport({ kind: "server", url: "ws://frag16/play/socket" });
    FakeSocket.last!.fail();
    await expect(served.ready).rejects.toThrow("Can't reach the game server through Frag16 Server");
    const dev = openTransport({ kind: "dev", url: "ws://127.0.0.1:4101" });
    FakeSocket.last!.fail();
    await expect(dev.ready).rejects.toThrow("npm run dev:bridge");
  });

  it("use the link a page opens itself, as Frag16's game client does", () => {
    const link = { ready: Promise.resolve(), send: () => {}, onDatagram: () => {}, onClose: () => {}, close: () => {} };
    expect(openTransport({ kind: "link", open: () => link })).toBe(link);
  });

  it("keep datagrams the engine sends before the socket opens, copied, and send them once it does", async () => {
    vi.stubGlobal("WebSocket", FakeSocket);
    const link = openTransport({ kind: "server", url: "ws://frag16/play/socket" });
    const socket = FakeSocket.last!;
    expect(socket.url).toBe("ws://frag16/play/socket");
    const buffer = new Uint8Array([1, 2, 3]);
    link.send(buffer);
    buffer.fill(0);
    socket.open();
    await link.ready;
    expect(socket.sent).toEqual([new Uint8Array([1, 2, 3])]);
  });

  it("open the WebSocket class a page gives, where the page's own WebSocket is someone else's", async () => {
    vi.stubGlobal(
      "WebSocket",
      vi.fn(() => {
        throw Error("the page's own WebSocket was opened");
      }),
    );
    const link = socketBridge("wss://relay/servers/1.2.3.4:27015/socket", "unreachable", FakeSocket as never);
    const socket = FakeSocket.last!;
    expect(socket.url).toBe("wss://relay/servers/1.2.3.4:27015/socket");
    socket.open();
    await link.ready;
    link.send(new Uint8Array([7]));
    expect(socket.sent).toEqual([new Uint8Array([7])]);
  });
});
