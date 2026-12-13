// Pointer lock is how the game takes the mouse. The engine asks for it and drops the browser's answer, so a refusal
// (no click yet, the tab in the background, a headless browser) surfaced as an unhandled error. A refusal is
// normal, and the next click on the game asks again, so it is caught here.

type Lockable = Partial<Pick<HTMLCanvasElement, "requestPointerLock">>;

/** Makes `canvas.requestPointerLock()` swallow refusals, for every caller (the engine and our pause bar). */
export function catchPointerLockRefusals(canvas: Lockable): void {
  // Browsers without pointer lock have nothing to guard.
  if (typeof canvas.requestPointerLock !== "function") return;
  const request = canvas.requestPointerLock.bind(canvas);
  canvas.requestPointerLock = (options?: PointerLockOptions) => {
    const answer: Promise<void> | undefined = request(options);
    // Older browsers answer with nothing.
    answer?.catch(() => {});
    return answer;
  };
}
