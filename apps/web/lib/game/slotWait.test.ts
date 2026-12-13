import { afterEach, describe, expect, it, vi } from "vitest";
import {
  backoff,
  nextStep,
  sleepFor,
  type SlotCount,
  type TryResult,
  WAIT_POLICY,
  waitForSlot,
  type WaitStatus,
} from "./slotWait";

const even = () => 0.5;

/** A clock that only moves when the wait sleeps, and a record of every sleep. */
function fakeTime() {
  const time = { now: 0, sleeps: [] as number[] };
  return {
    time,
    now: () => time.now,
    sleep: async (ms: number, signal: AbortSignal) => {
      signal.throwIfAborted();
      time.sleeps.push(ms);
      time.now += ms;
    },
  };
}

const counts = (...list: (SlotCount | null)[]) => {
  let i = 0;
  return vi.fn(async () => list[Math.min(i++, list.length - 1)] ?? null);
};

const tries = (...list: TryResult[]) => {
  let i = 0;
  return vi.fn(async () => list[Math.min(i++, list.length - 1)]!);
};

const full = { players: 22, slots: 22 };
const free = { players: 21, slots: 22 };

describe("backoff between refused tries", () => {
  it("waits 5 s, then half as long again each time, up to 30 s", () => {
    expect([1, 2, 3, 4, 5, 6, 20].map((n) => backoff(n, WAIT_POLICY, even))).toEqual([
      5_000, 7_500, 11_250, 16_875, 25_313, 30_000, 30_000,
    ]);
  });

  it("spreads each pause by up to a fifth either way", () => {
    expect(backoff(1, WAIT_POLICY, () => 0)).toBe(4_000);
    expect(backoff(1, WAIT_POLICY, () => 1)).toBe(6_000);
    expect(backoff(10, WAIT_POLICY, () => 1)).toBe(36_000);
  });
});

describe("the next step", () => {
  it("looks again every 4 s while the server is full", () => {
    expect(nextStep({ count: full, nextTryAt: 0 }, 10_000, true)).toEqual({ kind: "wait", ms: 4_000 });
  });

  it("tries once a slot is free and the backoff is over", () => {
    expect(nextStep({ count: free, nextTryAt: 10_000 }, 10_000, true)).toEqual({ kind: "try" });
  });

  it("holds a try back until its backoff ends, looking again meanwhile", () => {
    expect(nextStep({ count: free, nextTryAt: 12_000 }, 10_000, true)).toEqual({ kind: "wait", ms: 2_000 });
    expect(nextStep({ count: free, nextTryAt: 30_000 }, 10_000, true)).toEqual({ kind: "wait", ms: 4_000 });
  });

  it("lets the backoff alone decide when the page can't look at the count", () => {
    expect(nextStep({ count: null, nextTryAt: 25_000 }, 10_000, false)).toEqual({ kind: "wait", ms: 15_000 });
    expect(nextStep({ count: null, nextTryAt: 25_000 }, 25_000, false)).toEqual({ kind: "try" });
    // A look that failed this time is an unknown count too.
    expect(nextStep({ count: null, nextTryAt: 0 }, 1_000, true)).toEqual({ kind: "try" });
  });
});

describe("waiting for a slot", () => {
  it("looks until a slot frees, then joins", async () => {
    const t = fakeTime();
    const look = counts(full, full, full, free);
    const tryJoin = tries("joined");
    const result = await waitForSlot({
      look,
      tryJoin,
      signal: new AbortController().signal,
      onStatus: () => {},
      now: t.now,
      sleep: t.sleep,
      random: even,
    });
    expect(t.time.sleeps).toEqual([4_000, 4_000, 4_000]);
    expect(look).toHaveBeenCalledTimes(4);
    expect(tryJoin).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ attempts: 1, waitedMs: 12_000 });
  });

  it("counts the try that found the server full, and backs off before the next", async () => {
    const t = fakeTime();
    const statuses: WaitStatus[] = [];
    const tryJoin = tries("refused", "joined");
    const result = await waitForSlot({
      look: counts(free),
      tryJoin,
      tried: 1,
      refused: 1,
      signal: new AbortController().signal,
      onStatus: (s) => statuses.push(s),
      now: t.now,
      sleep: t.sleep,
      random: even,
    });
    // 5 s after the first refusal, then 7.5 s after the second, looking every 4 s at most in between.
    expect(t.time.sleeps).toEqual([4_000, 1_000, 4_000, 3_500]);
    expect(tryJoin).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ attempts: 3, waitedMs: 12_500 });
    expect(statuses[0]).toEqual({ since: 0, attempts: 1, count: free, trying: false, nextTryAt: 5_000 });
    expect(statuses.filter((s) => s.trying).map((s) => s.attempts)).toEqual([2, 3]);
  });

  it("tries at each backoff without a count to look at", async () => {
    const t = fakeTime();
    const tryJoin = tries("refused", "refused", "joined");
    const result = await waitForSlot({
      tryJoin,
      tried: 1,
      refused: 1,
      signal: new AbortController().signal,
      onStatus: () => {},
      now: t.now,
      sleep: t.sleep,
      random: even,
    });
    expect(t.time.sleeps).toEqual([5_000, 7_500, 11_250]);
    expect(result).toEqual({ attempts: 4, waitedMs: 23_750 });
  });

  it("tries at once when the player starts the wait and a slot shows free, passing the count on", async () => {
    const t = fakeTime();
    const tryJoin = vi.fn(async (_signal: AbortSignal, _count: SlotCount | null): Promise<TryResult> => "joined");
    const onFree = { players: 20, slots: 22, map: "de_inferno" };
    const result = await waitForSlot({
      look: counts(onFree),
      tryJoin,
      tried: 1,
      signal: new AbortController().signal,
      onStatus: () => {},
      now: t.now,
      sleep: t.sleep,
      random: even,
    });
    expect(t.time.sleeps).toEqual([]);
    expect(tryJoin).toHaveBeenCalledWith(expect.any(AbortSignal), onFree);
    expect(result).toEqual({ attempts: 2, waitedMs: 0 });
  });

  it("treats a look that fails as not knowing, and tries on the backoff", async () => {
    const t = fakeTime();
    const look = vi.fn(async (): Promise<SlotCount | null> => {
      throw new Error("server.json didn't answer");
    });
    const result = await waitForSlot({
      look,
      tryJoin: tries("joined"),
      tried: 1,
      refused: 1,
      signal: new AbortController().signal,
      onStatus: () => {},
      now: t.now,
      sleep: t.sleep,
      random: even,
    });
    expect(t.time.sleeps).toEqual([4_000, 1_000]);
    expect(result.attempts).toBe(2);
  });

  it("stops when the player cancels, without another try", async () => {
    const t = fakeTime();
    const cancel = new AbortController();
    const tryJoin = tries("joined");
    const look = vi.fn(async () => {
      if (t.time.now >= 8_000) cancel.abort(new Error("Cancelled"));
      return full;
    });
    await expect(
      waitForSlot({ look, tryJoin, signal: cancel.signal, onStatus: () => {}, now: t.now, sleep: t.sleep }),
    ).rejects.toThrow("Cancelled");
    expect(tryJoin).not.toHaveBeenCalled();
  });

  it("passes on a try that ends the join for good", async () => {
    const t = fakeTime();
    await expect(
      waitForSlot({
        look: counts(free),
        tryJoin: async () => {
          throw new Error("invalid password");
        },
        signal: new AbortController().signal,
        onStatus: () => {},
        now: t.now,
        sleep: t.sleep,
      }),
    ).rejects.toThrow("invalid password");
  });
});

describe("sleeping", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves after the time given", async () => {
    vi.useFakeTimers();
    let done = false;
    void sleepFor(4_000, new AbortController().signal).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(3_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });

  it("ends at once on cancel, and leaves no timer behind", async () => {
    vi.useFakeTimers();
    const cancel = new AbortController();
    const sleeping = sleepFor(30_000, cancel.signal);
    cancel.abort(new Error("Cancelled"));
    await expect(sleeping).rejects.toThrow("Cancelled");
    expect(vi.getTimerCount()).toBe(0);
    await expect(sleepFor(1, cancel.signal)).rejects.toThrow("Cancelled");
  });
});
