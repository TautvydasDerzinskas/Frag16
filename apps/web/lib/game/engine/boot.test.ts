import { engineModules, type EngineModuleName } from "@outpost/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bootEngine, stopEngine } from "./boot";

const seen = vi.hoisted(() => ({ netAtInit: undefined as unknown }));

// A stand-in for the engine wrapper that records what it had when init() ran.
vi.mock("xash3d-fwgs", () => ({
  Xash3D: class {
    net: unknown;
    async init() {
      seen.netAtInit = this.net;
    }
  },
}));

const modules = Object.fromEntries(engineModules.map((name) => [name, new Uint8Array([0, 97, 115, 109])])) as Record<
  EngineModuleName,
  Uint8Array
>;
const boot = (net: object) =>
  bootEngine({ canvas: {} as HTMLCanvasElement, modules, net: net as never, onLine: () => {}, onFatal: () => {} });

describe("engine boot", () => {
  afterEach(() => vi.restoreAllMocks());

  it("hands the engine its network layer before it starts (the wrapper reads it only then)", async () => {
    const net = { name: "test net" };
    await boot(net);
    expect(seen.netAtInit).toBe(net);
  });

  it("keeps the module URLs alive after start-up, because the engine still loads libraries from them", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    await boot({});
    expect(revoke).not.toHaveBeenCalled();
  });

  it("stops the engine without letting its unwind throw replace the reason for stopping", () => {
    const quit = vi.fn(() => {
      throw Infinity;
    });
    expect(() => stopEngine({ quit })).not.toThrow();
    expect(quit).toHaveBeenCalled();
  });
});
