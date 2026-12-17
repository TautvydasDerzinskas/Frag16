// The engine's main loop with an unlimited frame rate, without the browser's 4 ms wait (docs/game-client.md, Frame
// rate). With gl_vsync 0, SDL asks EGL for a swap interval of 0, and Emscripten runs the loop on setTimeout(0). A chain
// of timers waits at least 4 ms a tick in a browser (the HTML timer nesting rule; 4.5 ms measured in Chromium), which
// held a frame that took 2.7 ms to about 150 a second. Emscripten's immediate mode has no such wait: this switches the
// loop to it, on a MessageChannel, whenever the engine turns vsync off. With vsync on, the loop stays on
// requestAnimationFrame. Wired up in boot.ts, before the engine's WebAssembly is instantiated.

/** Emscripten's main loop timing mode without a timer (emscripten_set_main_loop_timing). */
const EM_TIMING_SETIMMEDIATE = 2;

/** How long a tick that drew nothing waits before the next: short beside a frame, long beside a spin. */
export const IDLE_WAIT_MS = 1;

export type LoopPace = {
  /** The engine drew in the current tick (its WebGL context cleared, engine/display.ts). */
  drew(): void;
  /** A tick of the loop ended (Module.postMainLoop): whether it drew sets how soon the next one runs. */
  ticked(): void;
  /** Runs the loop's next tick: Emscripten's setImmediate in immediate mode. */
  schedule(run: () => void): void;
};

/**
 * Paces the loop in immediate mode. A tick that drew runs the next one at once, so a heavy frame waits for nothing. A
 * tick that drew nothing came before the engine's frame cap allowed a frame (fps_max, with sleeptime 0), and running
 * the next at once would spin the page's thread: it waits IDLE_WAIT_MS instead. That timer is always set from a
 * message task, so its nesting level stays 1 and the browser never stretches it to 4 ms.
 */
export function loopPace(post: (task: () => void) => void, wait: (task: () => void, ms: number) => void): LoopPace {
  let drawing = false;
  let drewLast = true;
  return {
    drew() {
      drawing = true;
    },
    ticked() {
      drewLast = drawing;
      drawing = false;
    },
    schedule(run) {
      if (drewLast) post(run);
      else post(() => wait(run, IDLE_WAIT_MS));
    },
  };
}

/** Runs tasks in order as soon as the page is free, on a MessageChannel: no timer, so no 4 ms wait. */
export function messagePoster(channel: MessageChannel = new MessageChannel()): (task: () => void) => void {
  const tasks: (() => void)[] = [];
  channel.port1.onmessage = () => tasks.shift()?.();
  return (task) => {
    tasks.push(task);
    channel.port2.postMessage(null);
  };
}

type Timing = (mode: number, value: number) => number;
type SwapInterval = ((display: number, interval: number) => number) & { sig?: unknown };

/**
 * Makes the engine's "vsync off" run its loop in Emscripten's immediate mode, on `schedule`. SDL sets vsync through
 * eglSwapInterval, which the engine takes by address (GOT.func). Emscripten resolves that from these imports after
 * instantiation, so the replacement must be in place before it, and Emscripten needs its signature (`sig`) to put it
 * in the function table. Emscripten's own eglSwapInterval sets the timer loop; this one then sets the immediate one,
 * through emscripten_set_main_loop_timing, which the imports carry too. False when the engine's imports don't have
 * what this needs: its loop then keeps the 4 ms wait.
 */
export function unclampLoop(
  imports: WebAssembly.Imports,
  schedule: (run: () => void) => void,
  scope: { setImmediate?: unknown } = globalThis,
): boolean {
  const env = imports.env as Record<string, unknown> | undefined;
  const timing = env?.emscripten_set_main_loop_timing as Timing | undefined;
  const swap = env?.eglSwapInterval as SwapInterval | undefined;
  if (!env || typeof timing !== "function" || typeof swap !== "function") return false;

  // Emscripten's immediate mode takes the page's setImmediate, if it has one, when the mode is first set, and keeps
  // it. The page has one only for that call, so nothing else on the page sees it.
  const immediate = () => {
    const had = Object.getOwnPropertyDescriptor(scope, "setImmediate");
    scope.setImmediate = schedule;
    try {
      timing(EM_TIMING_SETIMMEDIATE, 0);
    } finally {
      if (had) Object.defineProperty(scope, "setImmediate", had);
      else delete scope.setImmediate;
    }
  };
  const replacement: SwapInterval = (display, interval) => {
    const done = swap(display, interval);
    // EGL_TRUE: the swap interval was set, and with 0, the loop with it (EM_TIMING_SETTIMEOUT, 0).
    if (done === 1 && interval === 0) immediate();
    return done;
  };
  if (swap.sig !== undefined) replacement.sig = swap.sig;
  env.eglSwapInterval = replacement;
  return true;
}
