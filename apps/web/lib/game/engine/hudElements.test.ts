import { describe, expect, it } from "vitest";
import { STOCK_ELEMENTS } from "../match/attach";
import { HUD_DRAWS, hideAmmoCounter, hideHudElements, wasmDraw } from "./hudElements";
import { readCString, type EngineRuntime } from "./runtime";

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

/** An engine whose dlsym knows only `symbols`, with `table` as its function table. */
function fakeRuntime(symbols: Record<string, number>, table: WebAssembly.Table): EngineRuntime {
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

/**
 * A client whose HUD has the stock elements' Draws in slots 2, 3, 4, 7 and 8 (each drawing, returning 7) and the
 * radar's in 5.
 */
function client() {
  const table = new WebAssembly.Table({ initial: 10, element: "anyfunc" });
  for (const slot of [2, 3, 4, 5, 7, 8]) table.set(slot, drawReturning(7));
  const symbols = {
    [HUD_DRAWS.health]: 2,
    [HUD_DRAWS.armour]: 3,
    [HUD_DRAWS.scenario]: 4,
    _ZN9CHudRadar4DrawEf: 5,
    [HUD_DRAWS.spectator]: 6,
    _ZN9CHudTimer4DrawEf: 7,
    _ZN9CHudMoney4DrawEf: 8,
  };
  return { table, draw: hudCaller(table), rt: fakeRuntime(symbols, table) };
}

describe("switching off the game's HUD elements", () => {
  it("swaps each one's Draw for one that draws nothing, with the same signature", () => {
    const { draw, rt } = client();
    expect(hideHudElements(rt, ["health", "armour", "scenario"])).toBe(true);
    // The HUD's calls through the slots still type-check, and now draw nothing.
    expect([draw(2), draw(3), draw(4)]).toEqual([1, 1, 1]);
    // The radar is left alone.
    expect(draw(5)).toBe(7);
  });

  it("switches off all of the game's HUD that ours replaces, its clock and money too, and leaves its radar", () => {
    // cs16-client hides its clock and money only with the HideWeapon bit that also hides its radar, which stays.
    const { draw, rt } = client();
    expect(hideHudElements(rt, STOCK_ELEMENTS)).toBe(true);
    expect([2, 3, 4, 7, 8].map(draw)).toEqual([1, 1, 1, 1, 1]);
    expect(draw(5)).toBe(7);
  });

  it("switches off the spectator screen", () => {
    const { table, draw, rt } = client();
    table.set(6, drawReturning(7));
    expect(hideHudElements(rt, ["spectator"])).toBe(true);
    expect(draw(6)).toBe(1);
  });

  it("changes nothing when the client lacks any of them", () => {
    const { draw, rt } = client();
    // The spectator screen's slot is empty, so it isn't a function to replace.
    expect(hideHudElements(rt, ["health", "spectator"])).toBe(false);
    expect(draw(2)).toBe(7);
    const table = new WebAssembly.Table({ initial: 8, element: "anyfunc" });
    expect(hideHudElements(fakeRuntime({}, table), ["health"])).toBe(false);
  });
});

describe("replacing ammunition while retaining the crosshair and selection", () => {
  const symbols = { gHUD: 512, _ZN8CHudAmmo4DrawEf: 1, _ZN8CHudAmmo9DrawWListEf: 2 };
  it("limits the mask to the crosshair draw and respects server overrides", () => {
    const table = new WebAssembly.Table({ initial: 3, element: "anyfunc" });
    const rt = fakeRuntime(symbols, table);
    const bytes = new Uint8Array(rt.memory.buffer);
    const at = symbols.gHUD + 48;
    const seen: number[] = [];
    table.set(
      1,
      wasmDraw(() => {
        seen.push(bytes[at]!);
        return 7;
      }),
    );
    table.set(
      2,
      wasmDraw(() => {
        seen.push(bytes[at]!);
        return 1;
      }),
    );
    const draw = hudCaller(table);
    expect(hideAmmoCounter(rt)).toBe(true);
    for (const flags of [8, 1, 4]) {
      bytes[at] = flags;
      expect(draw(1)).toBe(7);
      expect(bytes[at]).toBe(flags);
    }
    expect(seen).toEqual([12, 8, 1, 4]);
  });

  it("restores flags even if memory grows and drawing fails", () => {
    const table = new WebAssembly.Table({ initial: 3, element: "anyfunc" });
    const rt = fakeRuntime(symbols, table);
    table.set(
      1,
      wasmDraw(() => {
        rt.memory.grow(1);
        throw new Error("draw");
      }),
    );
    table.set(2, drawReturning(1));
    expect(hideAmmoCounter(rt)).toBe(true);
    expect(() => hudCaller(table)(1)).toThrow("draw");
    expect(new Uint8Array(rt.memory.buffer)[symbols.gHUD + 48]).toBe(0);
  });

  it("keeps the native counter on clients without the required symbols", () => {
    const table = new WebAssembly.Table({ initial: 3, element: "anyfunc" });
    table.set(1, drawReturning(7));
    expect(hideAmmoCounter(fakeRuntime(symbols, table))).toBe(false);
    table.set(2, drawReturning(1));
    expect(hideAmmoCounter(fakeRuntime({ ...symbols, gHUD: 0 }, table))).toBe(false);
    expect(hudCaller(table)(1)).toBe(7);
  });
});
