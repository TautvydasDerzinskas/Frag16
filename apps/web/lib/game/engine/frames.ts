// The engine's frame rate, for the HUD's FPS counter. Emscripten calls back after each tick of the engine's main loop
// (Module.postMainLoop, see boot.ts), but with gl_vsync off a tick that comes sooner than fps_max allows draws nothing,
// so a tick counts as a frame only if the engine drew in it (its WebGL context cleared, see display.ts). Pure, so it
// is tested with made-up times.

/** Frames are counted over this long: long enough to read steadily, short enough to show a dip as it happens. */
export const FPS_WINDOW_MS = 1000;
/** Room for a second of frames at up to 1,024 a second; a faster screen is still counted, as 1,024. */
const KEPT = 1024;

export type FrameCounter = {
  /** The engine drew in the current tick; any number of times a tick. */
  drew(): void;
  /** A tick of the engine's main loop ended at `now` (ms, performance.now() based): a frame if it drew. */
  tick(now: number): void;
  /** Frames a second over the last FPS_WINDOW_MS before `now`; 0 before the first frame. */
  fps(now: number): number;
};

export function frameCounter(): FrameCounter {
  // A ring of frame times, so counting a frame never allocates.
  const times = new Float64Array(KEPT);
  let next = 0;
  let count = 0;
  let drawn = false;
  return {
    drew() {
      drawn = true;
    },
    tick(now) {
      if (!drawn) return;
      drawn = false;
      times[next] = now;
      next = (next + 1) % KEPT;
      count = Math.min(count + 1, KEPT);
    },
    fps(now) {
      const since = now - FPS_WINDOW_MS;
      let frames = 0;
      for (let i = 1; i <= count; i++) {
        const at = times[(next - i + KEPT) % KEPT]!;
        if (at <= since) break;
        if (at <= now) frames++;
      }
      return Math.round((frames * 1000) / FPS_WINDOW_MS);
    },
  };
}

/** How the HUD shows a frame rate: green at 60 and more, amber from 30, red below. */
export function fpsBand(fps: number): "good" | "warn" | "bad" {
  return fps >= 60 ? "good" : fps >= 30 ? "warn" : "bad";
}
