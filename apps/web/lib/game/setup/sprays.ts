// Frag16's own sprays: flat colours with a dark sticker outline, drawn from paths into the 128 by 128 picture the
// engine sends as the player's spray (it shows them up to cl_logomaxdim, 96 units, across). Pure data and geometry;
// paintSpray draws one onto any 2D canvas.

/** The size the sprays are drawn at, and the space their paths are in. */
export const ART_SIZE = 128;
/** How far the dark outline reaches past each shape, both sides together. */
const OUTLINE = 6;

/**
 * One shape: an SVG path (absolute M, L, C, Q, A and Z), filled, stroked, or both. Every shape gets the dark outline
 * under all the colour, unless `outline` is false (details drawn inside a shape).
 */
export type SprayLayer = {
  d: string;
  fill?: string;
  line?: string;
  width?: number;
  evenodd?: boolean;
  outline?: boolean;
};
export type SprayArt = { id: string; name: string; layers: readonly SprayLayer[] };

// ---- Geometry ----

export type Point = readonly [number, number];
/** Where a shape drawn in its own space goes: moved so `origin` is at 0, flipped, scaled, turned, then put `at`. */
type Place = { origin?: Point; flip?: boolean; scale?: number; turn?: number; at?: Point };

const fmt = (n: number) => String(Math.round(n * 10) / 10);

function placer({ origin = [0, 0], flip = false, scale = 1, turn = 0, at = [0, 0] }: Place) {
  const a = (turn * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return ([x, y]: Point): Point => {
    const lx = (x - origin[0]) * scale * (flip ? -1 : 1);
    const ly = (y - origin[1]) * scale;
    return [at[0] + lx * cos - ly * sin, at[1] + lx * sin + ly * cos];
  };
}

/** Corners as "x y x y …", as the sprays below write them, or as points. */
type Corners = string | readonly Point[];

function corners(list: Corners): readonly Point[] {
  if (typeof list !== "string") return list;
  const n = list.trim().split(/\s+/).map(Number);
  return Array.from({ length: n.length / 2 }, (_, i): Point => [n[2 * i]!, n[2 * i + 1]!]);
}

/** A closed polygon. */
export function poly(points: Corners, place: Place = {}): string {
  const p = placer(place);
  return `M${corners(points)
    .map((q) => p(q).map(fmt).join(" "))
    .join("L")}Z`;
}

/** Moves a path made of absolute M, L, C, Q and Z commands. */
export function shape(d: string, place: Place): string {
  const p = placer(place);
  return d.replace(/([MLCQ])([^MLCQZ]*)/g, (_, cmd: string, args: string) => {
    const n = args
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const out: string[] = [];
    for (let i = 0; i + 1 < n.length; i += 2)
      out.push(
        p([n[i]!, n[i + 1]!])
          .map(fmt)
          .join(" "),
      );
    return cmd + out.join(" ");
  });
}

export const circle = (cx: number, cy: number, r: number) =>
  `M${fmt(cx - r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)}Z`;

const rad = (deg: number) => (deg * Math.PI) / 180;

/** A feather: from `base`, `length` long towards `deg` (0 is right, 90 down), with a round tip. */
function feather([x, y]: Point, deg: number, length: number, width: number): string {
  const dx = Math.cos(rad(deg));
  const dy = Math.sin(rad(deg));
  const px = (-dy * width) / 2;
  const py = (dx * width) / 2;
  const tx = x + dx * (length - width / 2);
  const ty = y + dy * (length - width / 2);
  const r = fmt(width / 2);
  return `M${fmt(x + px)} ${fmt(y + py)}L${fmt(tx + px)} ${fmt(ty + py)}A${r} ${r} 0 0 0 ${fmt(tx - px)} ${fmt(ty - py)}L${fmt(x - px)} ${fmt(y - py)}Z`;
}

/** A spread wing from its shoulder at `root`, out to the right (`side` 1) or the left (-1). */
function wing(root: Point, side: 1 | -1, scale: number, colour: string, shade: string): SprayLayer[] {
  // The wing's bone rises from the shoulder and curves out; the feathers hang from it, longest at the tip.
  const bone = (t: number): Point => {
    // A quadratic curve from the shoulder, bent towards (10, -34), ending at the tip (46, -40).
    const x = 2 * (1 - t) * t * 10 + t * t * 46;
    const y = 2 * (1 - t) * t * -34 + t * t * -40;
    return [root[0] + side * x * scale, root[1] + y * scale];
  };
  const angle = (t: number) => {
    const deg = 108 - 88 * t;
    return side === 1 ? deg : 180 - deg;
  };
  const layers: SprayLayer[] = [];
  const quills = 8;
  for (let i = quills - 1; i >= 0; i--) {
    const t = 0.16 + (0.84 * i) / (quills - 1);
    layers.push({
      d: feather(bone(t), angle(t), (30 + 18 * t) * scale, 11 * scale),
      fill: colour,
      line: "#15130e",
      width: 1.4,
    });
  }
  for (let i = 5; i >= 0; i--) {
    const t = 0.08 + (0.8 * i) / 5;
    layers.push({
      d: feather(bone(t), angle(t), (16 + 8 * t) * scale, 12 * scale),
      fill: shade,
      line: "#15130e",
      width: 1.4,
      outline: false,
    });
  }
  const arm = [0, 0.25, 0.5, 0.75, 1].map(bone);
  layers.push({
    d: `M${arm.map((q) => q.map(fmt).join(" ")).join("L")}`,
    line: colour,
    width: 9 * scale,
  });
  return layers;
}

/** A star burst: `points` spikes between two radii. */
function burst(cx: number, cy: number, points: number, outer: number, inner: number, turn = 0): string {
  const corners: Point[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rad(turn + (180 * i) / points - 90);
    corners.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return poly(corners);
}

/** A digit on a seven-segment display, `h` tall. */
function digit(value: number, x: number, y: number, h: number): string {
  const w = h * 0.55;
  const t = h * 0.14;
  const half = h / 2;
  const across = (yy: number): Point[] => [
    [x + t, yy - t / 2],
    [x + w - t, yy - t / 2],
    [x + w - t, yy + t / 2],
    [x + t, yy + t / 2],
  ];
  const down = (xx: number, y0: number): Point[] => [
    [xx - t / 2, y0 + t / 2],
    [xx + t / 2, y0 + t / 2],
    [xx + t / 2, y0 + half - t / 2],
    [xx - t / 2, y0 + half - t / 2],
  ];
  const segments: Point[][] = [
    across(y), // a
    down(x + w, y), // b
    down(x + w, y + half), // c
    across(y + h), // d
    down(x, y + half), // e
    down(x, y), // f
    across(y + half), // g
  ];
  const on = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"][value]!;
  return [...on].map((s) => poly(segments["abcdefg".indexOf(s)]!)).join("");
}

// ---- Colours ----

const INK = "#15130e";
const WHITE = "#f6f2e6";
const SHADE = "#d3cab0";
const BONE = "#efe6cf";
const GOLD = "#f4c23a";
const GOLD_DARK = "#b98420";
const RED = "#e2352a";
const BLUE = "#2f6de0";
const STEEL = "#4a5058";
const STEEL_LIGHT = "#88919b";
const WOOD = "#b5652b";
const WOOD_DARK = "#7c3f17";
const OLIVE = "#9a9256";
const GREEN = "#55703c";
const ORANGE = "#f7861c";
const YELLOW = "#ffd43b";
const ACCENT = "#c4b550";
const PINK = "#f2a7b4";

// ---- Weapons, drawn facing right in their own space ----

function ak(place: Place): SprayLayer[] {
  const at = (points: string, fill: string): SprayLayer => ({ d: poly(points, place), fill });
  return [
    at("0 8 24 3 24 13 6 20 0 20", WOOD),
    at("33 12 41 12 38 27 30 26", WOOD_DARK),
    at("46 12 56 12 58 20 62 27 66 31 57 37 52 31 48 22", STEEL),
    at("24 3 62 3 62 13 24 13", STEEL),
    at("57 0 61 0 62 3 56 3", STEEL),
    at("62 1 80 1 80 5 62 5", WOOD_DARK),
    at("62 5 82 5 82 12 64 13 62 13", WOOD),
    at("80 0 85 0 85 10 80 10", STEEL),
    at("82 6 107 6 107 9 82 9", STEEL),
    at("99 1 102 1 103 6 98 6", STEEL),
    at("106 5 113 5 113 10 106 10", STEEL),
  ];
}

function awp(place: Place): SprayLayer[] {
  const at = (points: string, fill: string): SprayLayer => ({ d: poly(points, place), fill });
  return [
    at("0 6 8 4 28 4 34 8 40 8 40 16 30 23 8 23 0 26", GREEN),
    at("48 14 57 14 57 22 48 22", STEEL),
    at("38 5 68 5 68 14 38 14", GREEN),
    at("68 7 112 7 112 11 68 11", STEEL),
    at("110 5 119 5 119 13 110 13", STEEL),
    at("50 1 54 1 54 5 50 5", STEEL),
    at("61 1 65 1 65 5 61 5", STEEL),
    at("45 -4 69 -4 69 2 45 2", STEEL),
    at("40 -5 47 -5 47 3 40 3", STEEL_LIGHT),
    at("67 -6 76 -6 76 4 67 4", STEEL_LIGHT),
  ];
}

function deagle(place: Place): SprayLayer[] {
  return [
    {
      d: poly("12 20 32 20 30 30 26 56 4 56 8 34 10 24", place),
      fill: "#2b2620",
    },
    { d: shape("M32 20 Q34 34 46 32 Q50 30 50 20", place), line: GOLD_DARK, width: 3 },
    {
      d: poly("16 14 72 14 72 20 30 20 26 22 16 22", place),
      fill: GOLD_DARK,
    },
    {
      d: poly("4 0 78 0 84 4 84 14 4 14", place),
      fill: GOLD,
    },
    {
      d: [10, 14, 18, 22].map((x) => shape(`M${x} 3 L${x} 11`, place)).join(""),
      line: GOLD_DARK,
      width: 1.6,
      outline: false,
    },
    {
      d: poly("80 5 84 5 84 9 80 9", place),
      fill: INK,
      outline: false,
    },
  ];
}

/** A skull, 128 wide at `scale` 1, its middle at (cx, cy). */
function skull(cx: number, cy: number, scale: number): SprayLayer[] {
  const place: Place = { origin: [64, 62], scale, at: [cx, cy] };
  const eye = "M38 60 Q38 48 50 50 Q58 52 57 62 Q55 72 46 71 Q38 69 38 60 Z";
  return [
    {
      d: shape(
        "M64 18 C38 18 24 36 24 58 C24 72 31 82 40 88 L40 100 Q40 106 46 106 L82 106 Q88 106 88 100 L88 88 C97 82 104 72 104 58 C104 36 90 18 64 18 Z",
        place,
      ),
      fill: BONE,
    },
    { d: shape(eye, place) + shape(eye, { ...place, flip: true, origin: [64, 62] }), fill: INK, outline: false },
    { d: shape("M64 72 L58 84 L70 84 Z", place), fill: INK, outline: false },
    {
      d: shape("M46 94 L82 94 M54 94 L54 106 M64 94 L64 106 M74 94 L74 106", place),
      line: INK,
      width: 2.4,
      outline: false,
    },
  ];
}

// ---- Letters, in their own space ----

const G = "26 0 5 0 0 5 0 33 5 38 21 38 26 33 26 17 13 17 13 24 18 24 18 30 8 30 8 8 26 8";
const B = (place: Place) =>
  poly("0 0 20 0 27 6 27 15 23 19 28 24 28 34 22 40 0 40", place) +
  poly("8 7 17 7 19 9 19 13 17 15 8 15", place) +
  poly("8 23 18 23 20 25 20 31 18 33 8 33", place);
const A = (place: Place) =>
  poly("0 13 4 0 7 0 11 13 8 13 7 10 4 10 3 13", place) + poly("4.6 7.5 6.4 7.5 5.5 4", place);

// ---- The sprays ----

export const FRAG16_SPRAYS: readonly SprayArt[] = [
  {
    id: "frag16",
    name: "Frag16",
    layers: [
      { d: circle(64, 64, 46), line: ACCENT, width: 8 },
      { d: "M64 9L64 28M64 100L64 119M9 64L28 64M100 64L119 64", line: ACCENT, width: 8 },
      { d: "M46 42L57 42L57 86L46 86L46 54L39 54L39 49Z", fill: WHITE },
      {
        d: "M90 42L70 42L64 48L64 80L70 86L84 86L90 80L90 64L84 58L73 58L73 51L90 51ZM73 67L81 67L81 77L73 77Z",
        fill: WHITE,
        evenodd: true,
      },
    ],
  },
  {
    id: "winged-ak",
    name: "Winged AK",
    layers: [
      ...wing([67, 60], 1, 0.6, WHITE, SHADE),
      ...wing([61, 60], -1, 0.6, WHITE, SHADE),
      ...ak({ origin: [56, 18], scale: 1, turn: -38, at: [64, 72] }),
    ],
  },
  {
    id: "headshot",
    name: "Headshot",
    layers: [
      ...skull(64, 66, 1),
      { d: circle(64, 42, 18), line: RED, width: 4.5 },
      { d: "M64 14L64 31M64 53L64 70M36 42L53 42M75 42L92 42", line: RED, width: 4.5 },
      { d: circle(64, 42, 4.5), fill: INK, outline: false },
      { d: "M61.5 46L66.5 46L65.6 56Q64 59 62.4 56Z", fill: RED, outline: false },
    ],
  },
  {
    id: "gg",
    name: "GG",
    layers: [
      ...wing([42, 62], -1, 0.4, GOLD, GOLD_DARK),
      ...wing([86, 62], 1, 0.4, GOLD, GOLD_DARK),
      { d: poly(G, { scale: 1.1, at: [34, 44] }) + poly(G, { scale: 1.1, at: [65, 44] }), fill: GOLD },
    ],
  },
  {
    id: "c4",
    name: "C4",
    layers: [
      { d: burst(64, 64, 14, 58, 40), fill: ORANGE },
      { d: burst(64, 64, 14, 46, 32, 6), fill: YELLOW, outline: false },
      { d: "M40 60C26 52 22 38 32 28", line: RED, width: 3 },
      { d: "M88 60C102 52 106 38 96 28", line: BLUE, width: 3 },
      {
        d: poly("16 44 112 44 112 92 16 92"),
        fill: OLIVE,
      },
      { d: "M16 60L40 60M88 60L112 60M16 76L40 76M88 76L112 76", line: INK, width: 2, outline: false },
      {
        d: poly("24 44 32 44 32 92 24 92") + poly("96 44 104 44 104 92 96 92"),
        fill: "#35352e",
        outline: false,
      },
      {
        d: poly("40 48 88 48 88 88 40 88"),
        fill: "#1d1f1a",
      },
      {
        d: poly("44 52 84 52 84 68 44 68"),
        fill: "#3a0d0a",
        outline: false,
      },
      {
        d:
          digit(0, 48, 54, 12) +
          poly("60 57 62 57 62 59 60 59") +
          poly("60 62 62 62 62 64 60 64") +
          digit(0, 66, 54, 12) +
          digit(1, 75, 54, 12),
        fill: RED,
        outline: false,
      },
      {
        d: [0, 1, 2, 3]
          .flatMap((c) =>
            [0, 1].map((r) =>
              poly([
                [46 + c * 10, 72 + r * 8],
                [52 + c * 10, 72 + r * 8],
                [52 + c * 10, 77 + r * 8],
                [46 + c * 10, 77 + r * 8],
              ]),
            ),
          )
          .join(""),
        fill: "#9aa08a",
        outline: false,
      },
    ],
  },
  {
    id: "grenade",
    name: "Fire in the hole",
    layers: [
      {
        d: "M64 124C30 124 16 98 24 72C28 84 36 88 40 82C34 62 44 40 60 24C58 42 68 50 74 44C76 32 72 22 70 12C94 28 110 56 104 86C100 80 94 76 90 78C100 96 92 122 64 124Z",
        fill: ORANGE,
      },
      {
        d: "M64 118C44 118 36 100 42 86C46 94 52 96 54 92C50 78 56 64 66 56C66 68 72 72 78 68C88 82 88 116 64 118Z",
        fill: YELLOW,
        outline: false,
      },
      { d: circle(50, 46, 7), line: STEEL_LIGHT, width: 3 },
      { d: circle(64, 84, 24), fill: GREEN },
      { d: "M42 84Q64 92 86 84M64 60Q56 84 64 108", line: INK, width: 2, outline: false },
      {
        d: poly("56 52 72 52 72 62 56 62"),
        fill: STEEL_LIGHT,
      },
      {
        d: poly("58 46 70 46 70 52 58 52"),
        fill: STEEL,
      },
      {
        d: poly("70 48 80 50 90 72 85 75 76 56 70 56"),
        fill: STEEL_LIGHT,
      },
      { d: "M56 50L52 47", line: STEEL_LIGHT, width: 2.5 },
    ],
  },
  {
    id: "awp",
    name: "Crossed AWPs",
    layers: [
      ...awp({ origin: [82, 9], scale: 0.9, turn: -42, at: [64, 48] }),
      ...awp({ origin: [82, 9], scale: 0.9, turn: 42, flip: true, at: [64, 48] }),
      ...skull(64, 70, 0.46),
    ],
  },
  {
    id: "rush-b",
    name: "Rush B",
    layers: [
      { d: "M4 42L22 42M8 86L26 86", line: ORANGE, width: 4 },
      {
        d: poly("4 54 36 54 36 38 60 64 36 90 36 74 4 74"),
        fill: ORANGE,
      },
      { d: circle(84, 64, 38), fill: RED },
      { d: circle(84, 64, 31), line: WHITE, width: 3, outline: false },
      { d: B({ at: [70, 44] }), fill: WHITE, evenodd: true },
    ],
  },
  {
    id: "ace",
    name: "Ace",
    layers: [
      {
        d: poly("-26 -44 26 -44 32 -38 32 38 26 44 -26 44 -32 38 -32 -38", { turn: -10, at: [66, 70] }),
        fill: WHITE,
      },
      {
        d: shape(
          "M64 42C72 54 88 60 88 74C88 84 78 88 70 82C70 88 72 94 76 98L52 98C56 94 58 88 58 82C50 88 40 84 40 74C40 60 56 54 64 42Z",
          { origin: [64, 70], turn: -10, at: [66, 72] },
        ),
        fill: INK,
      },
      {
        d: A({ origin: [5.5, 6.5], turn: -10, at: [42, 34] }) + A({ origin: [5.5, 6.5], turn: 170, at: [90, 106] }),
        fill: RED,
        outline: false,
        evenodd: true,
      },
      {
        d: poly("0 20 0 4 8 12 14 0 20 12 28 4 28 20", { origin: [14, 10], scale: 1.2, turn: -24, at: [39, 26] }),
        fill: GOLD,
      },
    ],
  },
  {
    id: "deagle",
    name: "Golden Deagle",
    layers: [
      {
        d: "M66 34C46 26 32 34 10 28C22 38 24 42 14 48C32 50 34 56 8 66C28 70 34 76 14 90C38 86 48 92 66 96Z",
        fill: ORANGE,
      },
      {
        d: "M66 44C50 38 42 44 28 40C36 48 34 52 26 56C40 58 42 64 24 72C40 74 46 80 34 88C48 84 54 88 66 90Z",
        fill: YELLOW,
        outline: false,
      },
      ...deagle({ origin: [44, 28], scale: 1.1, turn: -14, at: [76, 62] }),
    ],
  },
  {
    id: "1hp",
    name: "1 HP",
    layers: [
      {
        d: "M64 110C40 92 12 74 12 46C12 30 24 18 40 18C52 18 60 26 64 34C68 26 76 18 88 18C104 18 116 30 116 46C116 74 88 92 64 110Z",
        fill: RED,
      },
      { d: "M26 44C26 34 32 28 40 28", line: "#ff8a7e", width: 4, outline: false },
      { d: "M64 34L58 46L68 54L60 64M62 84L68 92L64 100", line: INK, width: 3, outline: false },
      {
        d:
          poly("0 4 6 0 10 0 10 22 4 22 4 7 0 8", { scale: 1.15, at: [36, 52] }) +
          poly("0 0 6 0 6 8 12 8 12 0 18 0 18 22 12 22 12 14 6 14 6 22 0 22", { scale: 1.15, at: [53, 52] }) +
          poly("0 0 15 0 19 4 19 11 15 15 6 15 6 22 0 22", { scale: 1.15, at: [77, 52] }) +
          poly("6 5 13 5 13 10 6 10", { scale: 1.15, at: [77, 52] }),
        fill: WHITE,
        evenodd: true,
      },
    ],
  },
  {
    id: "bhop",
    name: "Bunny hop",
    layers: [
      { d: "M46 60C34 40 34 12 44 8C54 6 60 30 58 58Z", fill: WHITE },
      { d: "M80 58C78 30 86 6 96 10C106 16 98 42 88 62Z", fill: WHITE },
      { d: "M48 52C42 38 42 20 46 16C50 16 54 34 54 52Z", fill: PINK, outline: false },
      { d: "M84 52C84 34 88 18 94 18C98 22 94 40 88 54Z", fill: PINK, outline: false },
      { d: "M64 46C88 46 104 62 104 82C104 104 86 118 64 118C42 118 24 104 24 82C24 62 40 46 64 46Z", fill: WHITE },
      {
        d:
          poly("28 74 58 71 56 88 48 93 36 91 29 83") +
          poly("100 74 70 71 72 88 80 93 92 91 99 83") +
          poly("56 72 72 72 72 77 56 77"),
        fill: INK,
      },
      { d: "M35 78L44 76M77 78L86 76", line: WHITE, width: 2.5, outline: false },
      {
        d: poly("59 96 69 96 64 102"),
        fill: PINK,
        outline: false,
      },
      { d: "M64 102Q64 108 57 108M64 102Q64 108 71 108", line: INK, width: 2, outline: false },
    ],
  },
];

export const frag16Spray = (id: string) => FRAG16_SPRAYS.find((s) => s.id === id);

// ---- Painting ----

/** What paintSpray draws with: a canvas's 2D context, or a fake one in tests. */
export type Painter = {
  save(): void;
  restore(): void;
  scale(x: number, y: number): void;
  lineJoin: CanvasLineJoin;
  lineCap: CanvasLineCap;
  lineWidth: number;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  fillStyle: string | CanvasGradient | CanvasPattern;
  stroke(path: Path2D): void;
  fill(path: Path2D, rule?: CanvasFillRule): void;
};

/** Paints a spray `size` pixels square: every outline first, then the colours over them. */
export function paintSpray(
  painter: Painter,
  art: SprayArt,
  size: number,
  makePath: (d: string) => Path2D = (d) => new Path2D(d),
): void {
  const paths = art.layers.map((layer) => makePath(layer.d));
  painter.save();
  painter.scale(size / ART_SIZE, size / ART_SIZE);
  painter.lineJoin = "round";
  painter.lineCap = "round";
  painter.strokeStyle = INK;
  art.layers.forEach((layer, i) => {
    if (layer.outline === false) return;
    painter.lineWidth = OUTLINE + (layer.line ? (layer.width ?? 2) : 0);
    painter.stroke(paths[i]!);
  });
  art.layers.forEach((layer, i) => {
    if (layer.fill) {
      painter.fillStyle = layer.fill;
      painter.fill(paths[i]!, layer.evenodd ? "evenodd" : "nonzero");
    }
    if (layer.line) {
      painter.strokeStyle = layer.line;
      painter.lineWidth = layer.width ?? 2;
      painter.stroke(paths[i]!);
    }
  });
  painter.restore();
}
