import { describe, expect, it, vi } from "vitest";
import { readPlayerInfo } from "./players";
import { captureRuntime, readCString } from "./runtime";
import { asWasmHandler, findUserMessages, hookUserMessages } from "./userMessages";
import { weaponReader } from "./weapons";

/** A made-up engine memory holding the client's message table: { char name[32]; int number, size, func }. */
function memoryWithTable(at: number, names: string[]): Uint8Array {
  const bytes = new Uint8Array(4096);
  bytes.set(new TextEncoder().encode("ScoreInfo"), 100); // a stray copy of the name, not in a table
  const view = new DataView(bytes.buffer);
  names.forEach((name, i) => {
    const entry = at + i * 44;
    bytes.set(new TextEncoder().encode(name), entry);
    view.setInt32(entry + 32, 64 + i, true);
    view.setInt32(entry + 36, -1, true);
    view.setInt32(entry + 40, 500 + i, true);
  });
  return bytes;
}

describe("finding the client's HUD message handlers", () => {
  it("finds the whole table from one name, skipping a stray copy of it", () => {
    const entries = findUserMessages(
      memoryWithTable(1024, ["Health", "Battery", "ScoreInfo", "TeamInfo"]),
      0,
      4096,
      1000,
    );
    expect(entries.map((e) => [e.name, e.func])).toEqual([
      ["Health", 500],
      ["Battery", 501],
      ["ScoreInfo", 502],
      ["TeamInfo", 503],
    ]);
    expect(entries[0]!.address).toBe(1024);
  });

  it("finds nothing when no entry has a valid handler", () => {
    expect(findUserMessages(memoryWithTable(1024, ["Health", "ScoreInfo"]), 0, 4096, 100)).toEqual([]);
  });

  it("doesn't mistake a spectator update for an ItemStatus in the same handler slot", () => {
    const memory = new WebAssembly.Memory({ initial: 1 });
    const table = new WebAssembly.Table({ initial: 504, element: "anyfunc" });
    const at = 1024;
    new Uint8Array(memory.buffer).set(memoryWithTable(at, ["ScoreInfo", "ItemStatus", "Spectator"]));
    new DataView(memory.buffer).setInt32(at + 2 * 44 + 40, 501, true);
    table.set(
      501,
      asWasmHandler(() => 7),
    );
    const rt = {
      memory,
      table,
      staticData: { from: 0, to: 4096 },
      exports: { malloc: () => 0, free: () => {}, dlsym: () => 0 },
    };
    const item = vi.fn(() => false);
    hookUserMessages(rt, { ItemStatus: item }, (error) => {
      throw error;
    });
    const send = table.get(501) as (name: number, size: number, data: number) => number;
    expect(send(at + 88, 2, 2048)).toBe(7);
    expect(item).not.toHaveBeenCalled();
    expect(send(at + 44, 1, 2048)).toBe(1);
    expect(item).toHaveBeenCalledOnce();
  });

  it("turns a JavaScript function into one the engine's function table accepts", () => {
    const table = new WebAssembly.Table({ initial: 1, element: "anyfunc" });
    const seen = vi.fn((name: number, size: number, data: number) => name + size + data);
    table.set(0, asWasmHandler(seen));
    expect((table.get(0) as (a: number, b: number, c: number) => number)(1, 2, 3)).toBe(6);
    expect(seen).toHaveBeenCalledWith(1, 2, 3);
  });
});

describe("engine runtime", () => {
  it("tracks the client's weapon bits across memory growth and tolerates a missing HUD", () => {
    const memory = new WebAssembly.Memory({ initial: 1 });
    const table = new WebAssembly.Table({ initial: 1, element: "anyfunc" });
    const dlsym = vi.fn(() => 0);
    const rt = {
      memory,
      table,
      staticData: { from: 0, to: 0 },
      exports: { malloc: () => 1024, free: () => {}, dlsym },
    };
    expect(weaponReader(rt)).toBeUndefined();
    dlsym.mockReturnValue(2000);
    const read = weaponReader(rt)!;
    expect(readCString(new Uint8Array(memory.buffer), 1024)).toBe("gHUD");
    new DataView(memory.buffer).setUint32(12_000, 0xa0010000, true);
    expect(read()).toBe(0xa0010000);
    memory.grow(1);
    new DataView(memory.buffer).setUint32(12_000, 0xa0010010, true);
    expect(read()).toBe(0xa0010010);
  });

  it("takes the memory, table and static data range from the engine's imports", () => {
    const memory = new WebAssembly.Memory({ initial: 1 });
    const table = new WebAssembly.Table({ initial: 1, element: "anyfunc" });
    const exports = { malloc: () => 8, free: () => {}, dlsym: () => 0 };
    const rt = captureRuntime({ exports } as unknown as WebAssembly.Instance, {
      env: { memory, __indirect_function_table: table, __memory_base: 1024, __heap_base: 40_000 },
    });
    expect(rt.staticData).toEqual({ from: 1024, to: 40_000 });
    expect(() =>
      captureRuntime({ exports: {} } as unknown as WebAssembly.Instance, {
        env: { memory, __indirect_function_table: table },
      }),
    ).toThrow(/malloc/);
  });

  it("reads player names and flags from the client's player list", () => {
    const bytes = new Uint8Array(2048);
    const view = new DataView(bytes.buffer);
    const list = 64;
    bytes.set(new TextEncoder().encode("Guest42"), 1500);
    view.setUint32(list + 2 * 32, 1500, true);
    view.setInt16(list + 2 * 32 + 4, 35, true);
    bytes[list + 2 * 32 + 6] = 1;
    expect(readPlayerInfo(bytes, list)).toEqual([
      { index: 2, name: "Guest42", ping: 35, me: true, spectator: false, loss: 0, model: "", bot: false },
    ]);
    // The model the player wears, behind its own pointer.
    bytes.set(new TextEncoder().encode("zombie_source"), 1600);
    view.setUint32(list + 2 * 32 + 12, 1600, true);
    expect(readPlayerInfo(bytes, list)[0]?.model).toBe("zombie_source");
    expect(readCString(bytes, 1500, 4)).toBe("Gues");
  });
});
