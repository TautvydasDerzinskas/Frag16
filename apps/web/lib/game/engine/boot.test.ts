import { engineModules, type EngineModuleName } from "@frag16/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bootEngine, runDependencies, stopEngine } from "./boot";

const seen = vi.hoisted(() => ({
  netAtInit: undefined as unknown,
  /** Run dependencies left as init() resolves; the engine's libraries still loading, if any. */
  loadingAtInit: 0,
  monitor: undefined as ((left: number) => void) | undefined,
  postMainLoop: undefined as (() => void) | undefined,
}));

// A stand-in for the engine wrapper that records what it had when init() ran, and starts loading its libraries then,
// as Emscripten does: init() resolves while they still load.
vi.mock("xash3d-fwgs", () => ({
  Xash3D: class {
    net: unknown;
    constructor(
      readonly opts: { module: { monitorRunDependencies: (left: number) => void; postMainLoop: () => void } },
    ) {}
    async init() {
      seen.netAtInit = this.net;
      seen.postMainLoop = this.opts.module.postMainLoop;
      seen.monitor = this.opts.module.monitorRunDependencies;
      if (seen.loadingAtInit) seen.monitor(seen.loadingAtInit);
    }
  },
}));

const modules = Object.fromEntries(engineModules.map((name) => [name, new Uint8Array([0, 97, 115, 109])])) as Record<
  EngineModuleName,
  Uint8Array
>;
type Clearing = {
  clear: () => void;
  bufferSubData: (target: number, offset: number, data: ArrayBufferView) => void;
  writes: string[];
};
/**
 * A canvas with one WebGL context, which the engine clears in every frame it draws, with one of Emscripten's
 * temporary (unnamed) index buffers bound; `asked` keeps what was asked, `writes` the buffer calls that went through.
 */
const fakeCanvas = (asked: (object | undefined)[] = []) => {
  const writes: string[] = [];
  const gl = {
    ELEMENT_ARRAY_BUFFER: 0x8893,
    ELEMENT_ARRAY_BUFFER_BINDING: 0x8895,
    DYNAMIC_DRAW: 0x88e8,
    writes,
    clear: () => {},
    getParameter: () => ({}),
    bufferData: () => void writes.push("bufferData"),
    bufferSubData: () => void writes.push("bufferSubData"),
  };
  return {
    getContext: (_type: string, attributes?: object) => {
      asked.push(attributes);
      return gl;
    },
  } as unknown as HTMLCanvasElement;
};
const boot = (net: object, canvas = fakeCanvas()) =>
  bootEngine({ canvas, modules, net: net as never, onLine: () => {}, onFatal: () => {} });

describe("engine boot", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    seen.loadingAtInit = 0;
  });

  it("hands the engine its network layer before it starts (the wrapper reads it only then)", async () => {
    const net = { name: "test net" };
    await boot(net);
    expect(seen.netAtInit).toBe(net);
  });

  it("finishes only once the engine's libraries have loaded, since main() run sooner corrupts its memory", async () => {
    seen.loadingAtInit = 2;
    let booted = false;
    const boot_ = boot({}).then(() => (booted = true));
    await vi.waitFor(() => expect(seen.monitor).toBeDefined());
    await Promise.resolve();
    seen.monitor!(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(booted).toBe(false);
    seen.monitor!(0);
    await boot_;
    expect(booted).toBe(true);
  });

  it("counts a tick of the engine's main loop as a frame only if it drew", async () => {
    const canvas = fakeCanvas();
    const { frames } = await boot({}, canvas);
    const context = canvas.getContext("webgl2") as unknown as Clearing;
    context.clear();
    seen.postMainLoop!();
    // A tick fps_max holds back draws nothing.
    seen.postMainLoop!();
    context.clear();
    seen.postMainLoop!();
    expect(frames.fps(performance.now())).toBe(2);
  });

  it("gives the engine an opaque WebGL context, though it asks for alpha", async () => {
    const asked: (object | undefined)[] = [];
    const canvas = fakeCanvas(asked);
    await boot({}, canvas);
    canvas.getContext("webgl2", { alpha: true });
    expect(asked).toEqual([{ alpha: false, powerPreference: "high-performance" }]);
  });

  it("gives model indices new storage at each write, so Chrome doesn't wait for the GPU before drawing them", async () => {
    const canvas = fakeCanvas();
    await boot({}, canvas);
    const context = canvas.getContext("webgl2") as unknown as Clearing;
    context.bufferSubData(0x8893, 0, new Uint8Array(6));
    expect(context.writes).toEqual(["bufferData"]);
  });

  it("finishes at once when nothing is left loading", async () => {
    seen.loadingAtInit = 0;
    await expect(boot({})).resolves.toBeDefined();
  });

  it("follows run dependencies, waking every wait once none are left", async () => {
    const deps = runDependencies();
    await deps.settled();
    deps.monitor(3);
    const woken: number[] = [];
    void deps.settled().then(() => woken.push(1));
    void deps.settled().then(() => woken.push(2));
    deps.monitor(1);
    await Promise.resolve();
    expect(woken).toEqual([]);
    deps.monitor(0);
    await Promise.resolve();
    expect(woken).toEqual([1, 2]);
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
