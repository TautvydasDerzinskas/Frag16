import { describe, expect, it } from "vitest";
import {
  balance,
  contain,
  ease,
  framed,
  framedAspect,
  frameHeight,
  plan,
  README_WIDTH,
  thumbsHeight,
  TIMING,
} from "./layout";
import { SECTIONS } from "./sections";

describe("balance", () => {
  it.each(SECTIONS.map((section) => [section.id, section] as const))(
    "fills the README's width with %s's slideshow and thumbnails about as tall",
    (_id, section) => {
      const size = balance(section.slides.length, section.columns, section.stage, section.thumb);
      const cells = 2 * 27 + 1;
      const thumbs = section.columns * size.thumb + (section.columns - 1) * 4;
      expect(size.slideshow + thumbs + cells).toBe(README_WIDTH);
      const left = frameHeight(size.slideshow, section.stage);
      const right = thumbsHeight(section.slides.length, section.columns, size.thumb, section.thumb);
      expect(Math.abs(left - right)).toBeLessThan(6);
    },
  );

  it("gives the Docker section's eight 16:10 pictures two columns of 133", () => {
    expect(balance(8, 2, 1.6, 1.6)).toEqual({ slideshow: 485, thumb: 133 });
  });
});

describe("contain", () => {
  it("centres the widest box that fits, less the padding", () => {
    expect(contain(1000, 500, 1, 10)).toEqual({ x: 260, y: 10, width: 480, height: 480 });
    expect(contain(400, 1000, 2)).toEqual({ x: 0, y: 400, width: 400, height: 200 });
  });

  it("puts a picture and its bar in a box as wide as the picture", () => {
    const aspect = framedAspect(1280, 960, 30 / 1280);
    const box = contain(1280, 990, aspect);
    expect(box.width).toBe(1280);
    expect(framed(box, 30 / 1280)).toEqual({ bar: 30, picture: { x: 0, y: 30, width: 1280, height: 960 } });
  });
});

describe("plan", () => {
  it("fills each slide's progress bar, then wipes to the next and back to the first", () => {
    const steps = plan(3);
    expect(steps).toHaveLength(3 * (TIMING.ticks + TIMING.wipeFrames));
    const first = steps.slice(0, TIMING.ticks);
    expect(first.map((step) => step.progress)).toEqual(
      Array.from({ length: TIMING.ticks }, (_, i) => (i + 1) / TIMING.ticks),
    );
    expect(first.every((step) => step.slide === 0 && step.caption === 0 && step.wipe === 0)).toBe(true);
    const last = steps.at(-1)!;
    expect(last.slide).toBe(2);
    expect(last.caption).toBe(0);
  });

  it("changes the caption halfway through the wipe", () => {
    const wipe = plan(2).slice(TIMING.ticks, TIMING.ticks + TIMING.wipeFrames);
    for (const step of wipe) expect(step.caption).toBe(step.wipe >= 0.5 ? 1 : 0);
    expect(wipe.map((step) => step.wipe)).toEqual(wipe.map((step) => step.wipe).toSorted((a, b) => a - b));
  });

  it("holds each slide for the set time", () => {
    const total = plan(4).reduce((sum, step) => sum + step.delay, 0);
    expect(total).toBe(4 * (TIMING.hold + TIMING.wipeFrames * TIMING.wipeDelay));
  });

  it("doesn't wipe a slideshow of one", () => {
    expect(plan(1).every((step) => step.wipe === 0)).toBe(true);
  });
});

describe("ease", () => {
  it("starts and ends still, and passes half way at the middle", () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBe(0.5);
  });
});
