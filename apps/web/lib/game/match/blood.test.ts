import { describe, expect, it } from "vitest";
import { BLOOD_TIER, HEADSHOT_SPLAT, streakSplat } from "./announce";
import { splat, type SplatSpec } from "./blood";
import { AWARD_SPLATS } from "./roundEnd";

const SPECS: [string, SplatSpec][] = [
  ...Array.from({ length: 11 - BLOOD_TIER }, (_, i): [string, SplatSpec] => [
    `streak ${BLOOD_TIER + i}`,
    streakSplat(BLOOD_TIER + i),
  ]),
  ["headshot", HEADSHOT_SPLAT],
  ["best score award", AWARD_SPLATS.best],
  ["most damage award", AWARD_SPLATS.damage],
];

describe("blood splatter", () => {
  it("draws the same splatter for the same seed, and another for another", () => {
    const spec = streakSplat(7);
    expect(splat(spec)).toEqual(splat({ ...spec }));
    expect(splat({ ...spec, seed: spec.seed + 1 }).blob).not.toBe(splat(spec).blob);
    expect(splat(spec).flecks).toHaveLength(spec.flecks);
    expect(splat(spec).drips).toHaveLength(spec.drips);
  });

  it.each(SPECS)("keeps every drop of the %s splatter inside its box", (_, spec) => {
    // The HUD fades the blood with a mask, which clips whatever lies outside the box; the edge roughening moves the
    // drawing by up to half its scale.
    const { width, height, blob, flecks, drips } = splat(spec);
    const rough = Math.round(spec.size * 0.22) / 2;
    const inside = (x: number, y: number, reach: number, what: string) => {
      expect(x - reach - rough, `${what} left`).toBeGreaterThanOrEqual(0);
      expect(x + reach + rough, `${what} right`).toBeLessThanOrEqual(width);
      expect(y - reach - rough, `${what} top`).toBeGreaterThanOrEqual(0);
      expect(y + reach + rough, `${what} bottom`).toBeLessThanOrEqual(height);
    };
    // A Bézier curve stays within its control points.
    const numbers = blob.match(/-?\d+(\.\d+)?/g)!.map(Number);
    for (let i = 0; i < numbers.length; i += 2) inside(numbers[i]!, numbers[i + 1]!, 0, "blob");
    flecks.forEach((f, i) => inside(f.x, f.y, Math.max(f.rx, f.ry), `fleck ${i}`));
    drips.forEach((d, i) => {
      inside(d.x, d.y, d.width / 2, `drip ${i}`);
      inside(d.x, d.y + d.length, d.width * 0.8, `drip ${i} drop`);
    });
  });
});
