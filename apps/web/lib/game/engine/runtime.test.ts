import { describe, expect, it, vi } from "vitest";
import { readPlayerInfo } from "./players";
import { captureRuntime, readCString } from "./runtime";
import { asWasmHandler, findUserMessages } from "./userMessages";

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

  it("turns a JavaScript function into one the engine's function table accepts", () => {
    const table = new WebAssembly.Table({ initial: 1, element: "anyfunc" });
    const seen = vi.fn((name: number, size: number, data: number) => name + size + data);
    table.set(0, asWasmHandler(seen));
    expect((table.get(0) as (a: number, b: number, c: number) => number)(1, 2, 3)).toBe(6);
    expect(seen).toHaveBeenCalledWith(1, 2, 3);
  });
});

describe("engine runtime", () => {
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
