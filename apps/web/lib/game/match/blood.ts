// A blood splatter for the announcements (design/hud-radio-streaks.html): a rough blob, flecks thrown outward and
// drips running down, the same for the same seed. Pure geometry; BloodSplat.tsx draws it.

export type Splat = {
  width: number;
  height: number;
  /** The blob, a closed path. */
  blob: string;
  flecks: { x: number; y: number; rx: number; ry: number; angle: number }[];
  drips: { x: number; y: number; length: number; width: number }[];
};

export type SplatSpec = {
  seed: number;
  size: number;
  flecks: number;
  drips: number;
  dripMax: number;
  width: number;
  height: number;
};

const round = (n: number) => Math.round(n * 10) / 10;

export function splat({ seed, size, flecks, drips, dripMax, width, height }: SplatSpec): Splat {
  let s = Math.max(1, Math.floor(seed)) % 2147483647;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const cx = width / 2;
  const cy = height / 2;
  // Wider than tall, as blood thrown at a wall lands.
  const squash = 0.72;
  const n = 26;
  const points: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI + (random() - 0.5) * 0.2;
    let r = size * (0.62 + random() * 0.22);
    if (random() < 0.3) r *= 1.25 + random() * 0.45;
    points.push([cx + r * Math.cos(a), cy + r * Math.sin(a) * squash]);
  }
  // A smooth closed curve through the points (Catmull-Rom as cubic Béziers).
  let blob = `M${round(points[0]![0])} ${round(points[0]![1])}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [points[(i - 1 + n) % n]!, points[i]!, points[(i + 1) % n]!, points[(i + 2) % n]!];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    blob += `C${round(c1[0]!)} ${round(c1[1]!)} ${round(c2[0]!)} ${round(c2[1]!)} ${round(p2[0])} ${round(p2[1])}`;
  }
  blob += "Z";
  const out: Splat["flecks"] = [];
  for (let i = 0; i < flecks; i++) {
    const a = random() * 2 * Math.PI;
    const dist = size * (1 + random() * 1.1);
    const r = Math.max(1.2, (1 - (dist / size - 1) / 1.3) * (2 + random() * 5));
    out.push({
      x: round(cx + dist * Math.cos(a)),
      y: round(cy + dist * Math.sin(a) * squash),
      rx: round(r * (1 + random() * 1.4)),
      ry: round(r),
      angle: Math.round((a * 180) / Math.PI),
    });
  }
  const runs: Splat["drips"] = [];
  for (let i = 0; i < drips; i++) {
    runs.push({
      x: round(cx + (random() - 0.5) * size * 1.2),
      y: round(cy + size * 0.25),
      length: round(dripMax * (0.35 + random() * 0.65)),
      width: round(3 + random() * 4),
    });
  }
  return { width, height, blob, flecks: out, drips: runs };
}
