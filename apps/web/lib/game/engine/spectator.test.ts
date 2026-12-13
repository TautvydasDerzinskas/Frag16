import { describe, expect, it } from "vitest";
import { readCString, type EngineRuntime } from "./runtime";
import { readSpectatorView, SPEC, spectatorSource } from "./spectator";

/** An engine whose dlsym knows only `symbols`. */
function fakeRuntime(symbols: Record<string, number>): EngineRuntime {
  const memory = new WebAssembly.Memory({ initial: 1 });
  return {
    memory,
    table: new WebAssembly.Table({ initial: 8, element: "anyfunc" }),
    staticData: { from: 0, to: 0 },
    exports: {
      malloc: () => 1024,
      free: () => {},
      dlsym: (_handle, name) => symbols[readCString(new Uint8Array(memory.buffer), name)] ?? 0,
    },
  };
}

describe("the game's spectator camera", () => {
  it("reads the observer mode and the player watched from the client's globals", () => {
    const bytes = new Uint8Array(64);
    const view = new DataView(bytes.buffer);
    view.setInt32(8, SPEC.inEye, true);
    view.setInt32(12, 7, true);
    expect(readSpectatorView(bytes, 8, 12)).toEqual({ mode: SPEC.inEye, target: 7 });
  });

  it("reads them live from the running client, or not at all without its globals", () => {
    const rt = fakeRuntime({ g_iUser1: 256, g_iUser2: 260 });
    const view = new DataView(rt.memory.buffer);
    const source = spectatorSource(rt)!;
    expect(source.read()).toEqual({ mode: SPEC.none, target: 0 });
    view.setInt32(256, SPEC.roaming, true);
    expect(source.read()).toEqual({ mode: SPEC.roaming, target: 0 });
    expect(spectatorSource(fakeRuntime({ g_iUser1: 256 }))).toBeUndefined();
  });
});
