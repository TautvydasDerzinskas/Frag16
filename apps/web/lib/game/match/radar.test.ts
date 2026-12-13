import { describe, expect, it } from "vitest";
import {
  EMPTY_RADAR,
  GLIDE_MS,
  LEVEL_UNITS,
  markAt,
  RADAR_RANGE,
  radarSpot,
  withBomb,
  withMark,
  withoutMark,
} from "./radar";

const at = (x: number, y: number, z = 0) => ({ x, y, z });

describe("radar marks", () => {
  it("starts a new teammate where the server says, and glides a known one on from where it is", () => {
    const first = withMark(EMPTY_RADAR, 7, at(100, 0), 1000);
    expect(markAt(first.marks[7]!, 1000)).toEqual(at(100, 0));
    // The next position, a second later: drawn from the old one, halfway there half a second on.
    const next = withMark(first, 7, at(300, 0), 2000);
    expect(markAt(next.marks[7]!, 2000)).toEqual(at(100, 0));
    expect(markAt(next.marks[7]!, 2000 + GLIDE_MS / 2)).toEqual(at(200, 0));
    expect(markAt(next.marks[7]!, 2000 + GLIDE_MS * 3)).toEqual(at(300, 0));
    // A position that comes mid-glide starts from where the mark is drawn then.
    const turned = withMark(next, 7, at(200, 400), 2000 + GLIDE_MS / 2);
    expect(turned.marks[7]!.from).toEqual(at(200, 0));
  });

  it("ignores the 0, 0, 0 that free-for-all servers send for everyone", () => {
    expect(withMark(EMPTY_RADAR, 7, at(0, 0), 1000)).toBe(EMPTY_RADAR);
  });

  it("drops a teammate's mark, and leaves the radar as it was when there was none", () => {
    const radar = withMark(EMPTY_RADAR, 7, at(100, 0), 1000);
    expect(withoutMark(radar, 7).marks).toEqual({});
    expect(withoutMark(radar, 8)).toBe(radar);
  });

  it("keeps the bomb where it was dropped or planted, but not the 0, 0, 0 that hides the clock", () => {
    const dropped = withBomb(EMPTY_RADAR, { ...at(50, 60, 8), planted: false });
    expect(dropped.bomb).toEqual({ x: 50, y: 60, z: 8, planted: false });
    expect(withBomb(dropped, { ...at(0, 0), planted: true })).toBe(dropped);
    expect(withBomb(dropped, null).bomb).toBeNull();
    expect(withBomb(EMPTY_RADAR, null)).toBe(EMPTY_RADAR);
  });
});

describe("radar spots", () => {
  const north = { x: 0, y: 0, z: 0, yaw: 90 };

  it("puts what the camera faces up and what is on its right to the right", () => {
    // Facing north (+y): north is up, east (+x) is right.
    expect(radarSpot(north, at(0, 1000))).toMatchObject({ x: expect.closeTo(0), y: -0.5, edge: false });
    expect(radarSpot(north, at(1000, 0))).toMatchObject({ x: 0.5, y: expect.closeTo(0) });
    // Facing east (yaw 0): east is up, south (-y) is right.
    const east = { ...north, yaw: 0 };
    expect(radarSpot(east, at(1000, 0))).toMatchObject({ x: expect.closeTo(0), y: -0.5 });
    expect(radarSpot(east, at(0, -1000))).toMatchObject({ x: 0.5, y: expect.closeTo(0) });
  });

  it("measures from the camera, wherever it is", () => {
    const spot = radarSpot({ x: 500, y: -200, z: 64, yaw: 90 }, at(500, -200 - RADAR_RANGE / 4, 64));
    expect(spot).toMatchObject({ x: expect.closeTo(0), y: 0.25, level: "level" });
  });

  it("draws a teammate farther than the radar reaches on its nearest side", () => {
    const spot = radarSpot(north, at(RADAR_RANGE * 3, RADAR_RANGE * 1.5));
    expect(spot.edge).toBe(true);
    expect(spot.x).toBeCloseTo(1);
    expect(spot.y).toBeCloseTo(-0.5);
  });

  it("tells a teammate on another floor", () => {
    expect(radarSpot(north, at(100, 100, LEVEL_UNITS + 1)).level).toBe("above");
    expect(radarSpot(north, at(100, 100, -LEVEL_UNITS - 1)).level).toBe("below");
    expect(radarSpot(north, at(100, 100, LEVEL_UNITS)).level).toBe("level");
  });
});
