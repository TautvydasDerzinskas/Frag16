import { describe, expect, it } from "vitest";
import { ART_SIZE, circle, FRAG16_SPRAYS, frag16Spray, paintSpray, type Painter, poly, shape } from "./sprays";

/** Every coordinate pair in a path, skipping the radii and flags of its arcs. */
function points(d: string): [number, number][] {
  const out: [number, number][] = [];
  for (const [, cmd, args] of d.matchAll(/([MLCQAZ])([^MLCQAZ]*)/g)) {
    const n = args!.trim()
      ? args!
          .trim()
          .split(/[\s,]+/)
          .map(Number)
      : [];
    if (cmd === "A") {
      for (let i = 0; i + 6 < n.length; i += 7) out.push([n[i + 5]!, n[i + 6]!]);
    } else for (let i = 0; i + 1 < n.length; i += 2) out.push([n[i]!, n[i + 1]!]);
  }
  return out;
}

describe("Frag16's sprays", () => {
  it("each has its own id and a name", () => {
    const ids = FRAG16_SPRAYS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const spray of FRAG16_SPRAYS) {
      expect(spray.name).not.toBe("");
      expect(frag16Spray(spray.id)).toBe(spray);
    }
    expect(frag16Spray("lambda")).toBeUndefined();
  });

  it("are well-formed paths that stay on the picture", () => {
    for (const spray of FRAG16_SPRAYS)
      for (const layer of spray.layers) {
        expect(layer.d, spray.id).toMatch(/^M[-\d. MLCQAZ]+$/);
        for (const [x, y] of points(layer.d)) {
          expect(Number.isFinite(x) && Number.isFinite(y), `${spray.id}: ${layer.d}`).toBe(true);
          expect(x, `${spray.id} x`).toBeGreaterThanOrEqual(0);
          expect(x, `${spray.id} x`).toBeLessThanOrEqual(ART_SIZE);
          expect(y, `${spray.id} y`).toBeGreaterThanOrEqual(0);
          expect(y, `${spray.id} y`).toBeLessThanOrEqual(ART_SIZE);
        }
      }
  });

  it("paints every outline before any colour, at the size asked", () => {
    const calls: string[] = [];
    const painter: Painter = {
      save: () => calls.push("save"),
      restore: () => calls.push("restore"),
      scale: (x, y) => calls.push(`scale ${x} ${y}`),
      lineJoin: "miter",
      lineCap: "butt",
      lineWidth: 1,
      strokeStyle: "",
      fillStyle: "",
      stroke(path) {
        calls.push(`stroke ${String(path)} ${String(this.strokeStyle)} ${this.lineWidth}`);
      },
      fill(path, rule) {
        calls.push(`fill ${String(path)} ${String(this.fillStyle)} ${rule}`);
      },
    };
    const art = {
      id: "test",
      name: "Test",
      layers: [
        { d: "M0 0L10 0L10 10Z", fill: "#f00" },
        { d: "M1 1L2 2", line: "#0f0", width: 3 },
        { d: "M3 3L4 4L4 3Z", fill: "#00f", outline: false, evenodd: true },
      ],
    };
    paintSpray(painter, art, 64, (d) => d as unknown as Path2D);
    expect(calls).toEqual([
      "save",
      "scale 0.5 0.5",
      "stroke M0 0L10 0L10 10Z #15130e 6",
      "stroke M1 1L2 2 #15130e 9",
      "fill M0 0L10 0L10 10Z #f00 nonzero",
      "stroke M1 1L2 2 #0f0 3",
      "fill M3 3L4 4L4 3Z #00f evenodd",
      "restore",
    ]);
  });
});

describe("spray geometry", () => {
  it("places, flips, scales and turns shapes", () => {
    expect(
      poly([
        [0, 0],
        [10, 0],
        [10, 5],
      ]),
    ).toBe("M0 0L10 0L10 5Z");
    expect(poly("0 0 10 0 10 5")).toBe("M0 0L10 0L10 5Z");
    expect(poly([[10, 0]], { origin: [10, 0], at: [64, 64] })).toBe("M64 64Z");
    expect(poly([[2, 0]], { flip: true, scale: 2, at: [10, 10] })).toBe("M6 10Z");
    expect(poly([[10, 0]], { turn: 90 })).toBe("M0 10Z");
    expect(shape("M0 0 L10 0 Q10 10 0 10 Z", { at: [5, 5] })).toBe("M5 5L15 5Q15 15 5 15Z");
    expect(circle(64, 64, 10)).toBe("M54 64A10 10 0 1 0 74 64A10 10 0 1 0 54 64Z");
  });
});
