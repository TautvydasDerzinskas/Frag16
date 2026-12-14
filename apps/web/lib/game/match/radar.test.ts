import { describe, expect, it } from "vitest";
import {
  EMPTY_RADAR,
  GLIDE_MS,
  GRID_MAJOR_UNITS,
  GRID_UNITS,
  LEVEL_UNITS,
  markAt,
  RADAR_MARGIN,
  RADAR_RANGE,
  RADAR_SIDE,
  radarGridView,
  radarLook,
  radarMapView,
  radarNorth,
  radarOffset,
  radarScale,
  radarSpot,
  withBlast,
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

  it("remembers where the bomb was planted once it's off the radar, for its end", () => {
    const planted = withBomb(EMPTY_RADAR, { ...at(50, 60, 8), planted: true });
    expect(planted.planted).toEqual(at(50, 60, 8));
    const gone = withBomb(planted, null);
    expect(gone.bomb).toBeNull();
    expect(gone.planted).toEqual(at(50, 60, 8));
    // Dropped and picked up again before any plant: nowhere yet.
    expect(withBomb(EMPTY_RADAR, { ...at(50, 60), planted: false }).planted).toBeNull();
  });

  it("puts the bomb's end where it was planted, and nowhere when the client never heard where", () => {
    const gone = withBomb(withBomb(EMPTY_RADAR, { ...at(50, 60, 8), planted: true }), null);
    expect(withBlast(gone, "exploded", 9000).blast).toEqual({ x: 50, y: 60, z: 8, kind: "exploded", at: 9000 });
    expect(withBlast(gone, "defused", 9000).blast?.kind).toBe("defused");
    expect(withBlast(EMPTY_RADAR, "exploded", 9000)).toBe(EMPTY_RADAR);
  });
});

describe("radar spots", () => {
  const north = { x: 0, y: 0, z: 0, yaw: 90 };

  it("puts what the camera faces up and what is on its right to the right", () => {
    const half = RADAR_RANGE / 2;
    // Facing north (+y): north is up, east (+x) is right.
    expect(radarSpot(north, at(0, half))).toMatchObject({ x: expect.closeTo(0), y: -0.5, edge: false });
    expect(radarSpot(north, at(half, 0))).toMatchObject({ x: 0.5, y: expect.closeTo(0) });
    // Facing east (yaw 0): east is up, south (-y) is right.
    const east = { ...north, yaw: 0 };
    expect(radarSpot(east, at(half, 0))).toMatchObject({ x: expect.closeTo(0), y: -0.5 });
    expect(radarSpot(east, at(0, -half))).toMatchObject({ x: 0.5, y: expect.closeTo(0) });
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

describe("the radar's map picture", () => {
  const dust2 = { left: -2624, top: 3840, unitsPerPixel: 3, width: 1536, height: 1814 };

  /** Where the map point (x, y) is drawn: its picture pixel, moved, turned and moved as the transform says. */
  function drawn(view: { x: number; y: number; z: number; yaw: number }, side: number, x: number, y: number) {
    const map = radarMapView(view, dust2, side);
    const scale = map.width / dust2.width;
    const px = ((x - dust2.left) / dust2.unitsPerPixel) * scale + map.x;
    const py = ((dust2.top - y) / dust2.unitsPerPixel) * scale + map.y;
    const a = (map.angle * Math.PI) / 180; // CSS turns clockwise on the screen
    return { x: side / 2 + px * Math.cos(a) - py * Math.sin(a), y: side / 2 + px * Math.sin(a) + py * Math.cos(a) };
  }

  it("puts the camera's spot at the centre, whichever way it faces", () => {
    for (const yaw of [0, 90, 137, 270]) {
      const at = drawn({ x: 296, y: 2272, z: 0, yaw }, RADAR_SIDE, 296, 2272);
      expect(at.x).toBeCloseTo(RADAR_SIDE / 2, 6);
      expect(at.y).toBeCloseTo(RADAR_SIDE / 2, 6);
    }
  });

  it("draws every point of the map where a teammate standing on it shows", () => {
    for (const side of [RADAR_SIDE, 117, 504]) {
      const { reach } = radarScale(side);
      for (const yaw of [0, 45, 90, 200]) {
        const view = { x: 296, y: 2272, z: 0, yaw };
        for (const [x, y] of [
          [1152, 2464], // the A site, ahead and right of CT spawn
          [-300, 1800],
          [296, 2272 + RADAR_RANGE / 2],
        ] as const) {
          const spot = radarSpot(view, at(x, y));
          const on = drawn(view, side, x, y);
          expect(on.x).toBeCloseTo(side / 2 + spot.x * reach, 6);
          expect(on.y).toBeCloseTo(side / 2 + spot.y * reach, 6);
        }
      }
    }
  });

  it("leaves a north-facing picture unturned, at RADAR_RANGE across the radar's reach", () => {
    const map = radarMapView({ x: 0, y: 0, z: 0, yaw: 90 }, dust2, RADAR_SIDE);
    const perUnit = 63 / RADAR_RANGE; // a 140-pixel radar reaches 70 - 7 pixels from its centre
    const px = (units: number) => `${Math.round(units * perUnit * 100) / 100}px`;
    expect(map.angle).toBe(0);
    expect(map.width).toBeCloseTo(1536 * 3 * perUnit, 6);
    expect(map.transform).toBe(`translate(70px, 70px) rotate(0deg) translate(${px(-2624)}, ${px(-3840)})`);
  });

  it("draws the map at the scale its design chose, on the smaller square", () => {
    // design/hud-radar-map.html, B: 1,500 units over the 77 pixels from a 168-pixel radar's centre to its reach.
    expect(RADAR_RANGE / (RADAR_SIDE / 2 - RADAR_MARGIN)).toBeCloseTo(1500 / 77, 1);
  });
});

/** Where a point `local` pixels from an element's top left corner is drawn by a radar transform. */
function transformed(transform: string, local: { x: number; y: number }) {
  const [half, angle, u, v] = parse(transform);
  const px = local.x + u;
  const py = local.y + v;
  const t = (angle * Math.PI) / 180;
  return { x: half + px * Math.cos(t) - py * Math.sin(t), y: half + px * Math.sin(t) + py * Math.cos(t) };
}

/** A radar transform's numbers: translate(half, half) rotate(angle) translate(x, y). */
function parse(transform: string): [half: number, angle: number, x: number, y: number] {
  const m = transform.match(
    /^translate\((-?[\d.]+)px, \1px\) rotate\((-?[\d.]+)deg\) translate\((-?[\d.]+)px, (-?[\d.]+)px\)$/,
  );
  if (!m) throw new Error(`not a radar transform: ${transform}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
}

describe("the radar's survey grid", () => {
  const views = [
    { x: 296, y: 2272, z: 0, yaw: 90 },
    { x: -1500, y: -333, z: 0, yaw: 0 },
    { x: 4100, y: 17, z: 0, yaw: 137 },
    { x: 0, y: 0, z: 0, yaw: 271 },
  ];

  /** The grid's pixel, from its top left corner, where the map point (x, y) lies. */
  function onGrid(view: (typeof views)[number], side: number, x: number, y: number) {
    const [, , u, v] = parse(radarGridView(view, side).transform);
    const { perUnit } = radarScale(side);
    return { x: -u + (x - view.x) * perUnit, y: -v - (y - view.y) * perUnit };
  }

  it("draws every point of the map where a teammate standing on it shows", () => {
    for (const side of [RADAR_SIDE, 117]) {
      const { reach } = radarScale(side);
      for (const view of views) {
        const grid = radarGridView(view, side);
        for (const [x, y] of [
          [view.x, view.y],
          [view.x + 700, view.y - 300],
          // RADAR_RANGE away: as far as the radar reaches, whichever way it faces.
          [view.x - RADAR_RANGE * 0.8, view.y + RADAR_RANGE * 0.6],
        ] as const) {
          const spot = radarSpot(view, at(x, y));
          const drawn = transformed(grid.transform, onGrid(view, side, x, y));
          expect(drawn.x).toBeCloseTo(side / 2 + spot.x * reach, 1);
          expect(drawn.y).toBeCloseTo(side / 2 + spot.y * reach, 1);
        }
      }
    }
  });

  it("puts its lines on the map's multiples of GRID_UNITS, the brighter ones on GRID_MAJOR_UNITS'", () => {
    for (const view of views) {
      const grid = radarGridView(view, RADAR_SIDE);
      expect(grid.major / grid.cell).toBeCloseTo(GRID_MAJOR_UNITS / GRID_UNITS, 6);
      // Lines run from the grid's top left corner, a major line, every cell.
      const offWhole = (n: number) => Math.abs(n - Math.round(n));
      const corner = onGrid(view, RADAR_SIDE, 2048, -1024);
      expect(offWhole(corner.x / grid.major)).toBeLessThan(0.01);
      expect(offWhole(corner.y / grid.major)).toBeLessThan(0.01);
      const line = onGrid(view, RADAR_SIDE, 256 * 5, 256 * 3);
      expect(offWhole(line.x / grid.cell)).toBeLessThan(0.01);
      expect(offWhole(line.y / grid.cell)).toBeLessThan(0.01);
      // And not between them.
      expect(offWhole(onGrid(view, RADAR_SIDE, 256 * 5 + 128, 0).x / grid.cell)).toBeGreaterThan(0.4);
    }
  });

  it("covers the radar's corners however it turns", () => {
    for (const side of [RADAR_SIDE, 117]) {
      for (const view of views) {
        const grid = radarGridView(view, side);
        const [half, angle, u, v] = parse(grid.transform);
        const t = (-angle * Math.PI) / 180;
        for (const [cx, cy] of [
          [0, 0],
          [side, 0],
          [0, side],
          [side, side],
        ] as const) {
          // The corner, turned back onto the grid.
          const dx = cx - half;
          const dy = cy - half;
          const gx = dx * Math.cos(t) - dy * Math.sin(t) - u;
          const gy = dx * Math.sin(t) + dy * Math.cos(t) - v;
          expect(gx).toBeGreaterThanOrEqual(0);
          expect(gy).toBeGreaterThanOrEqual(0);
          expect(gx).toBeLessThanOrEqual(grid.size);
          expect(gy).toBeLessThanOrEqual(grid.size);
        }
      }
    }
  });

  it("marks north on the rim where it lies", () => {
    const inset = 10;
    const reach = RADAR_SIDE / 2 - inset;
    const north = (yaw: number) => radarNorth({ x: 0, y: 0, z: 0, yaw }, RADAR_SIDE, inset);
    // Facing north it's up; facing east, on the left; facing south, down; facing north-east, the top left corner.
    expect(north(90)).toEqual({ x: expect.closeTo(0), y: expect.closeTo(-reach) });
    expect(north(0)).toEqual({ x: expect.closeTo(-reach), y: expect.closeTo(0) });
    expect(north(270)).toEqual({ x: expect.closeTo(0), y: expect.closeTo(reach) });
    expect(north(45)).toEqual({ x: expect.closeTo(-reach), y: expect.closeTo(-reach) });
  });
});

describe("radar offsets", () => {
  it("puts a point where a mark there would be, and past the rim when it's farther", () => {
    const view = { x: 296, y: 2272, z: 0, yaw: 137 };
    const { reach, perUnit } = radarScale(RADAR_SIDE);
    const near = at(800, 2000);
    const spot = radarSpot(view, near);
    expect(radarOffset(view, near, RADAR_SIDE)).toEqual({
      x: expect.closeTo(spot.x * reach),
      y: expect.closeTo(spot.y * reach),
    });
    const far = radarOffset({ ...view, yaw: 90 }, at(296, 2272 + RADAR_RANGE * 2), RADAR_SIDE);
    expect(far).toEqual({ x: expect.closeTo(0), y: expect.closeTo(-RADAR_RANGE * 2 * perUnit) });
  });
});

describe("the radar's look", () => {
  it("shows the map's picture as it is on servers without Zombie Plague", () => {
    expect(radarLook(null)).toBe("day");
  });

  it("goes dark by torchlight on Zombie Plague for humans, the survivor, the dead and spectators", () => {
    for (const role of ["human", "survivor", "none"] as const) expect(radarLook({ role }), role).toBe("torch");
  });

  it("turns green for zombies, the first one too, and bloody for the nemesis", () => {
    expect(radarLook({ role: "zombie" })).toBe("zombie");
    expect(radarLook({ role: "first" })).toBe("zombie");
    expect(radarLook({ role: "nemesis" })).toBe("nemesis");
  });
});
