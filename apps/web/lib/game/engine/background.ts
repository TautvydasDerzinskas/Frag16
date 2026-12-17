// SDL on the web reports a hidden tab as HIDDEN. Xash only skips V_PreRender for MINIMIZED (HOST_SLEEP).
// Keep processing server packets there, without filling the GPU queue with frames nobody can see.
const MINIMIZED = 7;
const RESTORED = 9;
const BACKGROUND_HZ = 10;

type Page = Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;

/**
 * Unlimited can keep drawing in a hidden tab while Screen's requestAnimationFrame stops completely.
 * Reuse the engine's own callback on a slow timer for both. Cancel the previous loop first so a suspended
 * animation frame cannot start a second loop when the player returns.
 */
export function backgroundLoop(
  imports: WebAssembly.Imports,
  page: Page,
  exports: () => WebAssembly.Exports | undefined,
) {
  const env = imports.env;
  const start = env?.emscripten_set_main_loop_arg;
  const cancel = env?.emscripten_cancel_main_loop;
  const swap = env?.eglSwapInterval;
  if (!env || typeof start !== "function" || typeof cancel !== "function" || typeof swap !== "function") return;

  let loop: { callback: number; arg: number; fps: number } | undefined;
  let timing: { display: number; interval: number } | undefined;
  let hidden = false;
  const change = () => {
    if (!loop || page.hidden === hidden) return;
    const sdl = exports();
    const current = sdl?.SDL_GL_GetCurrentWindow;
    const send = sdl?.SDL_SendWindowEvent;
    if (typeof current !== "function" || typeof send !== "function") return;
    const handle = current();
    if (!handle) return;
    hidden = page.hidden;
    send(handle, hidden ? MINIMIZED : RESTORED, 0, 0);
    cancel();
    start(loop.callback, loop.arg, hidden ? BACKGROUND_HZ : loop.fps, 0);
    if (!hidden && timing) swap(timing.display, timing.interval);
  };
  const stop = () => {
    page.removeEventListener("visibilitychange", change);
    loop = undefined;
  };

  // Keep the signatures Emscripten uses when linking the engine's libraries.
  env.emscripten_set_main_loop_arg = Object.assign((callback: number, arg: number, fps: number, simulate: number) => {
    loop = { callback, arg, fps };
    page.addEventListener("visibilitychange", change);
    // The tab may already be hidden when the engine starts. Let it finish registering the loop first.
    if (page.hidden) queueMicrotask(change);
    return start(callback, arg, fps, simulate);
  }, start);
  env.emscripten_cancel_main_loop = Object.assign(() => {
    stop();
    cancel();
  }, cancel);
  env.eglSwapInterval = Object.assign((display: number, interval: number) => {
    // Applying a swap interval switches Emscripten's scheduler. Defer that until the tab is visible.
    const result = hidden ? 1 : swap(display, interval);
    if (result === 1) timing = { display, interval };
    return result;
  }, swap);
  return stop;
}
