import { describe, expect, it } from "vitest";
import { readCString, type EngineRuntime } from "./runtime";
import { hideSpectatorScreen, readSpectatorView, SPEC, spectatorSource } from "./spectator";

/** (func (param i32 f32) (result i32) i32.const N), with the signature of a HUD element's Draw. */
const drawReturning = (n: number) =>
  new WebAssembly.Instance(
    new WebAssembly.Module(
      new Uint8Array([
        0x00,
        0x61,
        0x73,
        0x6d,
        0x01,
        0x00,
        0x00,
        0x00,
        0x01,
        0x07,
        0x01,
        0x60,
        0x02,
        0x7f,
        0x7d,
        0x01,
        0x7f,
        0x03,
        0x02,
        0x01,
        0x00,
        0x07,
        0x05,
        0x01,
        0x01,
        0x66,
        0x00,
        0x00,
        0x0a,
        0x06,
        0x01,
        0x04,
        0x00,
        0x41,
        n,
        0x0b,
      ]),
    ),
  ).exports.f as WebAssembly.ExportValue;

/**
 * Calls a slot of `table` the way the client's HUD calls Draw: call_indirect with Draw's signature, which traps
 * if the function in the slot has another.
 *   (import "e" "t" (table 1 funcref))
 *   (func (param i32) (result i32) i32.const 0 f32.const 0 local.get 0 call_indirect (type (func (param i32 f32) (result i32))))
 */
function hudCaller(table: WebAssembly.Table): (slot: number) => number {
  const wasm = new WebAssembly.Module(
    new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x0c, 0x02, 0x60, 0x02, 0x7f, 0x7d, 0x01, 0x7f, 0x60, 0x01,
      0x7f, 0x01, 0x7f, 0x02, 0x09, 0x01, 0x01, 0x65, 0x01, 0x74, 0x01, 0x70, 0x00, 0x01, 0x03, 0x02, 0x01, 0x01, 0x07,
      0x08, 0x01, 0x04, 0x63, 0x61, 0x6c, 0x6c, 0x00, 0x00, 0x0a, 0x10, 0x01, 0x0e, 0x00, 0x41, 0x00, 0x43, 0x00, 0x00,
      0x00, 0x00, 0x20, 0x00, 0x11, 0x00, 0x00, 0x0b,
    ]),
  );
  return new WebAssembly.Instance(wasm, { e: { t: table } }).exports.call as (slot: number) => number;
}

/** An engine whose dlsym knows only `symbols`. */
function fakeRuntime(
  symbols: Record<string, number>,
  table = new WebAssembly.Table({ initial: 8, element: "anyfunc" }),
): EngineRuntime {
  const memory = new WebAssembly.Memory({ initial: 1 });
  return {
    memory,
    table,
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

  it("swaps the client's spectator screen for one that draws nothing, with the same signature", () => {
    const table = new WebAssembly.Table({ initial: 8, element: "anyfunc" });
    table.set(5, drawReturning(7));
    const draw = hudCaller(table);
    expect(draw(5)).toBe(7);
    expect(hideSpectatorScreen(fakeRuntime({ _ZN16CHudSpectatorGui4DrawEf: 5 }, table))).toBe(true);
    // The HUD's call through the slot still type-checks, and now draws nothing.
    expect(draw(5)).toBe(1);
  });

  it("leaves a client without a spectator screen alone", () => {
    const table = new WebAssembly.Table({ initial: 8, element: "anyfunc" });
    expect(hideSpectatorScreen(fakeRuntime({}, table))).toBe(false);
    // A symbol whose slot is empty isn't a function to replace.
    expect(hideSpectatorScreen(fakeRuntime({ _ZN16CHudSpectatorGui4DrawEf: 3 }, table))).toBe(false);
    expect(table.get(3)).toBeNull();
  });
});
