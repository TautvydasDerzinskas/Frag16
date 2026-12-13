import { describe, expect, it } from "vitest";
import { fpsBand, frameCounter } from "./frames";

/** `count` drawn frames evenly over `ms`, ending at `end`. */
function frames(counter: ReturnType<typeof frameCounter>, count: number, ms: number, end: number) {
  for (let i = count - 1; i >= 0; i--) {
    counter.drew();
    counter.tick(end - (i * ms) / count);
  }
}

describe("FPS counter", () => {
  it("counts the engine's frames over the last second", () => {
    const counter = frameCounter();
    expect(counter.fps(0)).toBe(0);
    frames(counter, 60, 1000, 5000);
    expect(counter.fps(5000)).toBe(60);
  });

  it("shows a dip as it happens, without the frames before it", () => {
    const counter = frameCounter();
    frames(counter, 60, 1000, 1000);
    frames(counter, 41, 1000, 2000);
    expect(counter.fps(2000)).toBe(41);
    // Nothing drawn for a second: nothing counted.
    expect(counter.fps(3001)).toBe(0);
  });

  it("counts only the ticks the engine drew in, once each", () => {
    // fps_max 72 on a 144 Hz screen: the main loop ticks 144 times, the engine draws in every other one.
    const counter = frameCounter();
    for (let i = 0; i < 144; i++) {
      if (i % 2 === 0) {
        counter.drew();
        counter.drew();
      }
      counter.tick(1000 + (i * 1000) / 144);
    }
    expect(counter.fps(1999)).toBe(72);
  });

  it("keeps counting past what it holds", () => {
    const counter = frameCounter();
    frames(counter, 3000, 10_000, 10_000);
    expect(counter.fps(10_000)).toBe(300);
  });

  it("says how a frame rate is", () => {
    expect(fpsBand(144)).toBe("good");
    expect(fpsBand(60)).toBe("good");
    expect(fpsBand(59)).toBe("warn");
    expect(fpsBand(30)).toBe("warn");
    expect(fpsBand(29)).toBe("bad");
  });
});
