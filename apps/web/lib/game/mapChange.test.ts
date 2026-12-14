import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GIVE_UP_MS, holdEsc, holdKey, LOOK_EVERY_MS, nextMap, STALE_MS, watchNextMap } from "./mapChange";
import type { SlotCount } from "./slotWait";

const on = (map?: string): SlotCount => ({ players: 4, slots: 16, map });

describe("the next map, from the server's state", () => {
  it("is the map it names, once that isn't the map before", () => {
    expect(nextMap(on("de_inferno"), "de_dust2", null, 0)).toBe("de_inferno");
  });

  it("isn't the map before while the state may still be the old one", () => {
    expect(nextMap(on("de_dust2"), "de_dust2", null, 60_000)).toBeNull();
    expect(nextMap(on("de_dust2"), "de_dust2", 1000, 1000 + STALE_MS - 1)).toBeNull();
  });

  it("is the same map again, read long enough after the engine reached the server: a restart", () => {
    expect(nextMap(on("de_dust2"), "de_dust2", 1000, 1000 + STALE_MS)).toBe("de_dust2");
  });

  it("is unknown without a map in the state, or without a state", () => {
    expect(nextMap(on(), "de_dust2", 0, 60_000)).toBeNull();
    expect(nextMap(null, "de_dust2", 0, 60_000)).toBeNull();
  });
});

describe("watching for the next map", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A server whose state names `maps` in turn, one per read, then the last for good. */
  function server(...maps: (string | null)[]) {
    let reads = 0;
    const look = vi.fn(async (signal: AbortSignal) => {
      signal.throwIfAborted();
      const map = maps[Math.min(reads++, maps.length - 1)];
      return map === null ? null : on(map);
    });
    return look;
  }

  it("reads until the state names another map, then says which, once", async () => {
    const look = server("de_dust2", "de_dust2", "de_inferno");
    const onMap = vi.fn();
    watchNextMap({ look, previous: "de_dust2", onMap });
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS * 5);
    expect(onMap.mock.calls).toEqual([["de_inferno"]]);
    expect(look).toHaveBeenCalledTimes(3);
  });

  it("takes the same map once the engine has been on the next map's server long enough", async () => {
    const look = server("de_dust2");
    const onMap = vi.fn();
    const watch = watchNextMap({ look, previous: "de_dust2", onMap });
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS * 3);
    expect(onMap).not.toHaveBeenCalled();
    watch.connected();
    await vi.advanceTimersByTimeAsync(STALE_MS + LOOK_EVERY_MS);
    expect(onMap.mock.calls).toEqual([["de_dust2"]]);
  });

  it("tries again after a read that fails or can't say", async () => {
    let reads = 0;
    const look = vi.fn(async () => {
      reads++;
      if (reads === 1) throw new Error("offline");
      return reads === 2 ? null : on("de_nuke");
    });
    const onMap = vi.fn();
    watchNextMap({ look, previous: "de_dust2", onMap });
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS * 3);
    expect(onMap.mock.calls).toEqual([["de_nuke"]]);
  });

  it("doesn't ask again while a slow read runs", async () => {
    let answer = (_count: SlotCount) => {};
    const look = vi.fn(() => new Promise<SlotCount>((resolve) => (answer = resolve)));
    const onMap = vi.fn();
    watchNextMap({ look, previous: "de_dust2", onMap });
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS * 4);
    expect(look).toHaveBeenCalledTimes(1);
    answer(on("de_aztec"));
    await vi.advanceTimersByTimeAsync(0);
    expect(onMap.mock.calls).toEqual([["de_aztec"]]);
  });

  it("stops reading on stop, and says nothing after", async () => {
    let answer = (_count: SlotCount) => {};
    const look = vi.fn(() => new Promise<SlotCount>((resolve) => (answer = resolve)));
    const onMap = vi.fn();
    const watch = watchNextMap({ look, previous: "de_dust2", onMap });
    watch.stop();
    answer(on("de_aztec"));
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS * 4);
    expect(onMap).not.toHaveBeenCalled();
    expect(look).toHaveBeenCalledTimes(1);
  });

  it("gives up on a state that never says", async () => {
    const look = server(null);
    watchNextMap({ look, previous: "de_dust2", onMap: () => {} });
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS + LOOK_EVERY_MS * 5);
    const reads = look.mock.calls.length;
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS * 10);
    expect(look).toHaveBeenCalledTimes(reads);
    expect(reads).toBeLessThanOrEqual(GIVE_UP_MS / LOOK_EVERY_MS + 1);
  });
});

describe("keys while the next map loads", () => {
  const key = (type: string) => ({ type, stopImmediatePropagation: vi.fn() });

  it("keeps presses from the engine and our screens", () => {
    for (const type of ["keydown", "keypress"]) {
      const event = key(type);
      holdKey(event);
      expect(event.stopImmediatePropagation).toHaveBeenCalledOnce();
    }
  });

  it("lets key ups through, so a key held as the map changed is let go", () => {
    const event = key("keyup");
    holdKey(event);
    expect(event.stopImmediatePropagation).not.toHaveBeenCalled();
  });

  it("keeps Esc from the engine while the first map loads, and nothing else", () => {
    const held: string[] = [];
    const key = (code: string, type: string) => ({
      code,
      type,
      preventDefault: () => held.push(`${type} ${code} default`),
      stopImmediatePropagation: () => held.push(`${type} ${code}`),
    });
    holdEsc(key("Escape", "keydown"));
    holdEsc(key("Escape", "keypress"));
    holdEsc(key("Escape", "keyup"));
    holdEsc(key("KeyW", "keydown"));
    expect(held).toEqual(["keydown Escape default", "keydown Escape", "keypress Escape default", "keypress Escape"]);
  });
});
