// Tells a page when the reader's day may have changed, so the logo can change its dress: Frag16 Server's window stays
// open for days, and a tab can be left open overnight.

/** The part of `document` the watch uses. */
export type Page = {
  readonly visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
};

/** Milliseconds from `now` to a second past the reader's next midnight, so the new day is the one read. */
export function untilNextDay(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  return next.getTime() - now.getTime();
}

/**
 * Calls `onDay` just after each local midnight, and whenever the page is shown again: a timer can't be trusted
 * across a laptop's sleep or in a tab in the background. Returns the stop.
 */
export function watchLocalDay(onDay: () => void, page: Page = document): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      onDay();
      schedule();
    }, untilNextDay(new Date()));
  };
  const onShown = () => {
    if (page.visibilityState !== "visible") return;
    onDay();
    schedule();
  };
  schedule();
  page.addEventListener("visibilitychange", onShown);
  return () => {
    clearTimeout(timer);
    page.removeEventListener("visibilitychange", onShown);
  };
}
