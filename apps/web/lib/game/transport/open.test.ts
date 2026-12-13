import { afterEach, describe, expect, it, vi } from "vitest";
import { openTransport } from "./open";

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
    const outpost = openTransport({ kind: "outpost", url: "ws://outpost/play/socket" });
    FakeSocket.last!.fail();
    await expect(outpost.ready).rejects.toThrow("Can't reach the game server through Outpost");
    const dev = openTransport({ kind: "dev", url: "ws://127.0.0.1:4101" });
    FakeSocket.last!.fail();
    await expect(dev.ready).rejects.toThrow("npm run dev:bridge");
  });

  it("keep datagrams the engine sends before the socket opens, copied, and send them once it does", async () => {
    vi.stubGlobal("WebSocket", FakeSocket);
    const link = openTransport({ kind: "outpost", url: "ws://outpost/play/socket" });
    const socket = FakeSocket.last!;
    expect(socket.url).toBe("ws://outpost/play/socket");
    const buffer = new Uint8Array([1, 2, 3]);
    link.send(buffer);
    buffer.fill(0);
    socket.open();
    await link.ready;
    expect(socket.sent).toEqual([new Uint8Array([1, 2, 3])]);
  });
});
