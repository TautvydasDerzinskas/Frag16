import { afterEach, describe, expect, it, vi } from "vitest";
import { untilNextDay, watchLocalDay, type Page } from "./watch.ts";

/** A page whose visibility the test sets, and whose visibilitychange it fires. */
function fakePage(): Page & { show(state: "visible" | "hidden"): void; listeners: Set<() => void> } {
  const listeners = new Set<() => void>();
  let visibilityState = "visible";
  return {
    get visibilityState() {
      return visibilityState;
    },
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
    show(state) {
      visibilityState = state;
      for (const listener of listeners) listener();
    },
    listeners,
  };
}

describe("untilNextDay", () => {
  it("counts to a second past the next local midnight", () => {
    expect(untilNextDay(new Date(2026, 11, 13, 23, 59, 0))).toBe(61_000);
    expect(untilNextDay(new Date(2026, 11, 31, 12, 0, 0))).toBe(12 * 60 * 60 * 1000 + 1000);
  });
});

describe("watchLocalDay", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("calls back just after each midnight", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 13, 23, 59, 0) });
    const onDay = vi.fn<() => void>();
    const stop = watchLocalDay(onDay, fakePage());
    vi.advanceTimersByTime(60_000);
    expect(onDay).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(onDay).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(onDay).toHaveBeenCalledTimes(2);
    stop();
  });

  it("calls back when the page is shown again, not when it's hidden", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 13, 12) });
    const onDay = vi.fn<() => void>();
    const page = fakePage();
    const stop = watchLocalDay(onDay, page);
    page.show("hidden");
    expect(onDay).not.toHaveBeenCalled();
    page.show("visible");
    expect(onDay).toHaveBeenCalledTimes(1);
    stop();
  });

  it("stops its timer and its listener", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 13, 23, 59, 0) });
    const onDay = vi.fn<() => void>();
    const page = fakePage();
    const stop = watchLocalDay(onDay, page);
    stop();
    expect(page.listeners.size).toBe(0);
    vi.advanceTimersByTime(2 * 24 * 60 * 60 * 1000);
    expect(onDay).not.toHaveBeenCalled();
  });
});
