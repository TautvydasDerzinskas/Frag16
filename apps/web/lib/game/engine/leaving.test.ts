import { describe, expect, it, vi } from "vitest";
import { carriesDisconnect, connectionless, LeaveWatch, RECONNECT_GRACE_MS } from "./leaving";

/** Writes bits as the engine does (net_buffer.c): each value from its low bit up, from the low end of each byte. */
class Bits {
  private readonly bytes: number[] = [];
  private bit = 0;

  write(value: number, count: number): this {
    for (let i = 0; i < count; i++, this.bit++) {
      const index = this.bit >> 3;
      this.bytes[index] = (this.bytes[index] ?? 0) | (((value >>> i) & 1) << (this.bit & 7));
    }
    return this;
  }

  bytesOf(...values: number[]): this {
    for (const value of values) this.write(value, 8);
    return this;
  }

  text(value: string): this {
    return this.bytesOf(...new TextEncoder().encode(value), 0);
  }

  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** A client's netchan packet: sequence, acknowledgement and qport (Netchan_TransmitBits), then `body`. */
function packet(body: (bits: Bits) => Bits): Uint8Array {
  return body(new Bits().write(1234, 32).write(1233, 32).write(27005, 16)).done();
}

const CLC_MOVE = 2;
const CLC_STRINGCMD = 3;

describe("carriesDisconnect", () => {
  it("finds the engine's disconnect after the packet's header", () => {
    expect(carriesDisconnect(packet((bits) => bits.bytesOf(CLC_STRINGCMD).text("disconnect")))).toBe(true);
  });

  it("finds it at any bit, after a reliable message that doesn't end on a byte", () => {
    for (let extra = 1; extra < 8; extra++) {
      const sent = packet((bits) =>
        bits
          .write(0b1011011, 8 + extra)
          .bytesOf(CLC_STRINGCMD)
          .text("disconnect"),
      );
      expect(carriesDisconnect(sent), `${extra} bits`).toBe(true);
    }
  });

  it("ignores the other string commands, a player saying the word among them", () => {
    expect(carriesDisconnect(packet((bits) => bits.bytesOf(CLC_STRINGCMD).text("say disconnect")))).toBe(false);
    expect(carriesDisconnect(packet((bits) => bits.bytesOf(CLC_STRINGCMD).text("disconnected")))).toBe(false);
  });

  it("ignores the moves a match sends, and packets outside the connection", () => {
    let seed = 7;
    const noise = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) & 0xff;
    for (let i = 0; i < 200; i++) {
      const moves = packet((bits) => bits.bytesOf(CLC_MOVE, ...Array.from({ length: 40 }, noise)));
      expect(carriesDisconnect(moves)).toBe(false);
    }
    const outside = new Bits().bytesOf(0xff, 0xff, 0xff, 0xff).bytesOf(CLC_STRINGCMD).text("disconnect").done();
    expect(connectionless(outside)).toBe(true);
    expect(carriesDisconnect(outside)).toBe(false);
    expect(carriesDisconnect(new Uint8Array(4))).toBe(false);
  });
});

describe("LeaveWatch", () => {
  const disconnect = packet((bits) => bits.bytesOf(CLC_STRINGCMD).text("disconnect"));
  const move = packet((bits) => bits.bytesOf(CLC_MOVE, 1, 2, 3));

  /** A watch whose frame ends when `endFrame` is called. */
  function watch() {
    let left = 0;
    const queued: (() => void)[] = [];
    const leave = new LeaveWatch(
      () => left++,
      (callback) => queued.push(callback),
    );
    const endFrame = () => queued.splice(0).forEach((callback) => callback());
    return { leave, endFrame, left: () => left };
  }

  it("calls once when the engine leaves, which sends its disconnect three times", () => {
    const { leave, endFrame, left } = watch();
    leave.sent(move);
    endFrame();
    expect(left()).toBe(0);
    for (let i = 0; i < 3; i++) leave.sent(disconnect);
    expect(left()).toBe(0);
    endFrame();
    expect(left()).toBe(1);
  });

  it("lets a map change pass, where the engine says it is reconnecting", () => {
    const { leave, endFrame, left } = watch();
    for (let i = 0; i < 3; i++) leave.sent(disconnect);
    leave.reconnect();
    endFrame();
    expect(left()).toBe(0);
    // The next map, then leaving for good.
    leave.sent(disconnect);
    endFrame();
    expect(left()).toBe(1);
  });

  it("doesn't let a reconnect line on its own hide a later leave", () => {
    const { leave, endFrame, left } = watch();
    leave.reconnect();
    endFrame();
    leave.sent(disconnect);
    endFrame();
    expect(left()).toBe(1);
  });

  it("lets a map change pass when the engine asks for a challenge, even without the line", () => {
    const { leave, endFrame, left } = watch();
    leave.sent(disconnect);
    leave.sent(new Bits().bytesOf(0xff, 0xff, 0xff, 0xff).text("getchallenge steam\n").done());
    endFrame();
    expect(left()).toBe(0);
  });

  it("gives the engine its grace in the page's frames by default", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "performance"] });
    // A 60 Hz screen's frames.
    vi.stubGlobal("requestAnimationFrame", (callback: (now: number) => void) =>
      setTimeout(() => callback(performance.now()), 16),
    );
    try {
      let left = 0;
      const leave = new LeaveWatch(() => left++);
      leave.sent(disconnect);
      vi.advanceTimersByTime(RECONNECT_GRACE_MS - 20);
      expect(left).toBe(0);
      vi.advanceTimersByTime(40);
      expect(left).toBe(1);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
