import { describe, expect, it } from "vitest";
import { IDLE_WAIT_MS, loopPace, messagePoster, unclampLoop } from "./loop";

/** Emscripten's imports, as far as the loop goes: its eglSwapInterval sets the timer loop, as the real one does. */
function fakeImports() {
  const timings: { mode: number; value: number; setImmediate: unknown }[] = [];
  const scope: { setImmediate?: unknown } = {};
  const timing = (mode: number, value: number) => {
    timings.push({ mode, value, setImmediate: scope.setImmediate });
    return 0;
  };
  const swap = Object.assign(
    (display: number, interval: number) => {
      if (display !== 62000) return 0;
      timing(interval === 0 ? 0 : 1, interval);
      return 1;
    },
    { sig: "iii" },
  );
  const env: Record<string, unknown> = { emscripten_set_main_loop_timing: timing, eglSwapInterval: swap };
  const swapNow = (display: number, interval: number) =>
    (env.eglSwapInterval as (display: number, interval: number) => number)(display, interval);
  return { imports: { env } as WebAssembly.Imports, env, timings, scope, swap, swapNow };
}

describe("the engine's loop with an unlimited frame rate", () => {
  it("runs the next tick at once after one that drew, and waits a moment after one that didn't", () => {
    const posted: (() => void)[] = [];
    const waits: number[] = [];
    const pace = loopPace(
      (task) => posted.push(task),
      (task, ms) => {
        waits.push(ms);
        task();
      },
    );
    const ran: string[] = [];

    // Before any tick, and after one that drew: straight on.
    pace.schedule(() => ran.push("first"));
    pace.drew();
    pace.ticked();
    pace.schedule(() => ran.push("after a frame"));
    for (const task of posted.splice(0)) task();
    expect(ran).toEqual(["first", "after a frame"]);
    expect(waits).toEqual([]);

    // Too soon for the engine's frame cap: it drew nothing, and the next tick waits, set from a message task.
    pace.ticked();
    pace.schedule(() => ran.push("after an empty tick"));
    expect(ran).toHaveLength(2);
    for (const task of posted.splice(0)) task();
    expect(waits).toEqual([IDLE_WAIT_MS]);
    expect(ran.at(-1)).toBe("after an empty tick");

    // A tick counts only its own drawing.
    pace.drew();
    pace.ticked();
    pace.ticked();
    pace.schedule(() => ran.push("again"));
    for (const task of posted.splice(0)) task();
    expect(waits).toEqual([IDLE_WAIT_MS, IDLE_WAIT_MS]);
  });

  it("switches the loop to Emscripten's immediate mode when the engine turns vsync off", () => {
    const fake = fakeImports();
    const schedule = () => {};
    expect(unclampLoop(fake.imports, schedule, fake.scope)).toBe(true);
    expect(fake.swapNow(62000, 0)).toBe(1);
    // Emscripten's own timer loop first, then the immediate one, which takes the setImmediate it finds then.
    expect(fake.timings).toEqual([
      { mode: 0, value: 0, setImmediate: undefined },
      { mode: 2, value: 0, setImmediate: schedule },
    ]);
    // The page keeps no setImmediate of ours.
    expect("setImmediate" in fake.scope).toBe(false);
    // Emscripten puts the import in the function table by its signature: the engine takes it by address.
    expect((fake.env.eglSwapInterval as { sig?: unknown }).sig).toBe("iii");
  });

  it("leaves vsync on, and a refused swap interval, as Emscripten has them", () => {
    const fake = fakeImports();
    unclampLoop(fake.imports, () => {}, fake.scope);
    expect(fake.swapNow(62000, 1)).toBe(1);
    expect(fake.swapNow(1, 0)).toBe(0);
    expect(fake.timings.map((t) => t.mode)).toEqual([1]);
  });

  it("puts back a setImmediate the page had", () => {
    const fake = fakeImports();
    const pages = () => {};
    fake.scope.setImmediate = pages;
    unclampLoop(fake.imports, () => {}, fake.scope);
    fake.swapNow(62000, 0);
    expect(fake.scope.setImmediate).toBe(pages);
  });

  it("changes nothing when the engine's imports lack what it needs", () => {
    const fake = fakeImports();
    delete fake.env.emscripten_set_main_loop_timing;
    expect(unclampLoop(fake.imports, () => {}, fake.scope)).toBe(false);
    expect(fake.env.eglSwapInterval).toBe(fake.swap);
    expect(unclampLoop({} as WebAssembly.Imports, () => {}, fake.scope)).toBe(false);
  });

  it("runs posted tasks in order, without a timer", async () => {
    const channel = new MessageChannel();
    const post = messagePoster(channel);
    const ran: number[] = [];
    await new Promise<void>((done) => {
      post(() => ran.push(1));
      post(() => ran.push(2));
      post(() => {
        ran.push(3);
        done();
      });
    });
    channel.port1.close();
    expect(ran).toEqual([1, 2, 3]);
  });
});
