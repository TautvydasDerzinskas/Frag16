import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";
import { backgroundLoop } from "./background";
import { unclampLoop } from "./loop";

function tab(hidden = false) {
  const page = Object.assign(new EventTarget(), { hidden });
  const visibility = (value: boolean) => {
    page.hidden = value;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  const send = vi.fn();
  const start = vi.fn();
  const cancel = vi.fn();
  const swap = vi.fn<(display: number, interval: number) => number>(() => 1);
  const timing = vi.fn(() => 0);
  const env = {
    emscripten_set_main_loop_arg: Object.assign((...args: number[]) => start(...args), { sig: "vppii" }),
    emscripten_cancel_main_loop: () => cancel(),
    eglSwapInterval: (display: number, interval: number) => swap(display, interval),
    emscripten_set_main_loop_timing: timing,
  };
  unclampLoop({ env }, () => {}, {});
  const stop = backgroundLoop({ env }, page, () => ({ SDL_GL_GetCurrentWindow: () => 55, SDL_SendWindowEvent: send }));
  env.emscripten_set_main_loop_arg(12, 34, 0, 1);
  return { visibility, send, start, cancel, swap, timing, env, stop };
}

describe("the engine in a background tab", () => {
  it.each([0, 1])("keeps a slow network tick, then restores gl_vsync %i once", (interval) => {
    const { visibility, send, start, cancel, swap, timing, env } = tab();
    env.eglSwapInterval(62000, interval);
    timing.mockClear();
    visibility(true);
    visibility(true);
    expect(send).toHaveBeenCalledWith(55, 7, 0, 0);
    expect(cancel).toHaveBeenCalledOnce();
    expect(start).toHaveBeenLastCalledWith(12, 34, 10, 0);
    expect(swap).toHaveBeenCalledOnce();
    expect(timing).not.toHaveBeenCalled();
    visibility(false);
    visibility(false);
    expect(send).toHaveBeenLastCalledWith(55, 9, 0, 0);
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledTimes(3);
    expect(start).toHaveBeenLastCalledWith(12, 34, 0, 0);
    expect(swap).toHaveBeenCalledTimes(2);
    expect(swap).toHaveBeenLastCalledWith(62000, interval);
    expect(timing).toHaveBeenCalledTimes(interval === 0 ? 1 : 0);
    expect(env.emscripten_set_main_loop_arg.sig).toBe("vppii");
  });

  it("can finish joining while hidden without a graphics setting restarting drawing", async () => {
    const { visibility, start, swap, env } = tab(true);
    await Promise.resolve();
    expect(start).toHaveBeenLastCalledWith(12, 34, 10, 0);
    expect(env.eglSwapInterval(62000, 1)).toBe(1);
    expect(swap).not.toHaveBeenCalled();
    visibility(false);
    expect(swap).toHaveBeenCalledWith(62000, 1);
  });

  it("cannot revive a cancelled loop, even when it started hidden", async () => {
    const { visibility, start, env } = tab(true);
    env.emscripten_cancel_main_loop();
    await Promise.resolve();
    visibility(false);
    visibility(true);
    expect(start).toHaveBeenCalledOnce();
  });

  it("stops listening on a fatal exit", () => {
    const { visibility, start, stop } = tab();
    stop?.();
    visibility(true);
    expect(start).toHaveBeenCalledOnce();
  });

  it("finds the loop imports and SDL window functions in the shipped engine", () => {
    const wasm = createRequire(import.meta.url).resolve("xash3d-fwgs/xash.wasm");
    const engine = new WebAssembly.Module(readFileSync(wasm));
    expect(WebAssembly.Module.imports(engine).map(({ name }) => name)).toEqual(
      expect.arrayContaining(["emscripten_set_main_loop_arg", "emscripten_cancel_main_loop", "eglSwapInterval"]),
    );
    expect(WebAssembly.Module.exports(engine).map(({ name }) => name)).toEqual(
      expect.arrayContaining(["SDL_GL_GetCurrentWindow", "SDL_SendWindowEvent"]),
    );
  });
});
