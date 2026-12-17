import { describe, expect, it } from "vitest";
import { screenAwake, type SleepBlocker } from "./awake";

/** Electron's powerSaveBlocker, played by the test: the blocks it holds. */
function fakeBlocker() {
  const held = new Set<number>();
  let next = 1;
  const blocker: SleepBlocker = {
    start: () => {
      held.add(next);
      return next++;
    },
    stop: (id) => void held.delete(id),
  };
  return { blocker, held, started: () => next - 1 };
}

describe("keeping the screen awake during a match", () => {
  it("holds the screen awake on the game page alone, once however often it's shown", () => {
    const fake = fakeBlocker();
    const awake = screenAwake(fake.blocker);
    awake.showing("app://frag16/index.html");
    expect(fake.held.size).toBe(0);
    awake.showing("app://frag16/game.html");
    awake.showing("app://frag16/game.html");
    expect(fake.held.size).toBe(1);
    expect(fake.started()).toBe(1);
    // Back to the launcher: the screen may sleep again.
    awake.showing("app://frag16/index.html");
    expect(fake.held.size).toBe(0);
  });

  it("lets the screen sleep when the page or the window goes", () => {
    const fake = fakeBlocker();
    const awake = screenAwake(fake.blocker);
    awake.showing("app://frag16/game.html");
    awake.release();
    expect(fake.held.size).toBe(0);
    awake.release();
    awake.showing("app://frag16/game.html");
    expect(fake.held.size).toBe(1);
  });
});
