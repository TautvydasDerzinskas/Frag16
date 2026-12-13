// Frag16's mark on festive days: option B of design/festive-logo.html, the festive ring. The reticle's ring and ticks
// take the day's colours and shape, and the 16 at its centre stays. SVG text in the mark's 128 box, for Frag16
// Server's title bar, frag16.com's header and both tab icons.
//
// No ids, so a page can show a mark twice (the header and its card), and no styles, which Frag16 Server's page policy
// would block in an inline SVG: the flames' flicker and April Fools' turn are in scss/_festive.scss. Drawings stay
// inside FAVICON_BOX, so the tab icon shows all of each.
import type { FestiveDay } from "./days.ts";

/** Retro Panel's own colours, and each day's, kept flat. */
const C = {
  accent: "#c4b550",
  cream: "#f4f0dc",
  outline: "#1e2119",
  red: "#dd4b3c",
  green: "#5aa344",
  greenDark: "#2f6b28",
  leaf: "#8fcf5f",
  gold: "#f0c24a",
  orange: "#ec8a2c",
  orangeDark: "#a9561a",
  pink: "#f07fac",
  purple: "#a586e0",
  blue: "#6fa8e8",
  icy: "#c6e6fa",
  night: "#6b7fd0",
  brown: "#6b4226",
  beet: "#e7609d",
  terminal: "#a9c76c",
  pastel: "#8fc6ec",
  terracotta: "#c9602c",
  marigold: "#f39a1e",
  magenta: "#d9509a",
  glow: "#ffd65c",
  carved: "#3a2410",
} as const;

/** The tab icon's view: the mark's box with room for what a festive drawing puts past it. */
export const FAVICON_BOX = "-8 -8 144 144";

const round = (value: number) => Math.round(value * 100) / 100;
const at = (x: number, y: number, body: string, scale = 1, rotate = 0) =>
  `<g transform="translate(${x} ${y})${rotate ? ` rotate(${rotate})` : ""}${scale === 1 ? "" : ` scale(${scale})`}">${body}</g>`;
/** A point on a circle around the mark's centre, at `degrees` clockwise from the right. */
function point(degrees: number, radius = 46): [number, number] {
  const radians = (degrees * Math.PI) / 180;
  return [round(64 + radius * Math.cos(radians)), round(64 + radius * Math.sin(radians))];
}
function starPoints(cx: number, cy: number, outer: number, inner: number, tips = 5): string {
  return Array.from({ length: tips * 2 }, (_, index) => {
    const radians = ((-90 + (index * 180) / tips) * Math.PI) / 180;
    const radius = index % 2 ? inner : outer;
    return `${round(cx + radius * Math.cos(radians))},${round(cy + radius * Math.sin(radians))}`;
  }).join(" ");
}

// The plain mark (design/frag16-logo.html, option A): a ring, four ticks and the 16.
const ONE = "M46 42H57V86H46V54H39V49Z";
const SIX = "M90 42H70L64 48V80L70 86H84L90 80V64L84 58H73V51H90ZM73 67H81V77H73Z";
const TICK = { t: "M64 4v24", b: "M64 100v24", l: "M4 64h24", r: "M100 64h24" } as const;
type Tick = keyof typeof TICK;

function sixteen(fill: string = C.cream, outline = ""): string {
  const edge = outline ? ` stroke="${outline}" stroke-width="4" paint-order="stroke" stroke-linejoin="round"` : "";
  return `<g fill="${fill}"${edge}><path d="${ONE}"/><path fill-rule="evenodd" d="${SIX}"/></g>`;
}
const ring = (stroke: string = C.accent, width = 8) =>
  `<circle cx="64" cy="64" r="46" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
function ticks(stroke: string = C.accent, which = "tblr"): string {
  const path = [...which].map((tick) => TICK[tick as Tick]).join("");
  return `<path d="${path}" stroke="${stroke}" stroke-width="8" fill="none"/>`;
}
/** The ring from `from` to `to` degrees, clockwise. */
function arc(from: number, to: number, stroke: string): string {
  const [x0, y0] = point(from);
  const [x1, y1] = point(to);
  const large = (to - from + 360) % 360 > 180 ? 1 : 0;
  return `<path d="M${x0} ${y0}A46 46 0 ${large} 1 ${x1} ${y1}" stroke="${stroke}" stroke-width="8" fill="none"/>`;
}
const dot = (x: number, y: number, radius: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}"/>`;

/** A flame standing on 0,0, 14 tall; scss/_festive.scss makes it flicker. */
const flame = (x: number, y: number, scale = 1) =>
  at(
    x,
    y,
    `<g class="festive-flame"><path d="M0 -14 Q6 -6 0 0 Q-6 -6 0 -14Z" fill="${C.gold}" stroke="${C.orange}" stroke-width="1.6"/></g>`,
    scale,
  );
function burst(lines: string, dots: string): string {
  let body = "";
  for (let index = 0; index < 8; index++) {
    const a = (index * Math.PI) / 4;
    const b = a + Math.PI / 8;
    body += `<line x1="${round(6 * Math.cos(a))}" y1="${round(6 * Math.sin(a))}" x2="${round(18 * Math.cos(a))}" y2="${round(18 * Math.sin(a))}" stroke="${lines}" stroke-width="4" stroke-linecap="round"/>`;
    body += dot(round(14 * Math.cos(b)), round(14 * Math.sin(b)), 2.2, dots);
  }
  return body + dot(0, 0, 4, dots);
}
const tulip = (fill: string) =>
  `<path d="M0 14 C-9 10 -12 2 -10 -3 C-6 3 -3 7 0 11Z" fill="${C.green}" stroke="${C.outline}" stroke-width="1.5"/><path d="M-9 -1 C-11 -10 -9 -16 -7 -18 L-3.5 -12 L0 -19 L3.5 -12 L7 -18 C9 -16 11 -10 9 -1 Q0 5 -9 -1Z" fill="${fill}" stroke="${C.outline}" stroke-width="2" stroke-linejoin="round"/>`;
function shamrock(): string {
  const leaf = (rotate: number) =>
    `<path d="M0 0 C-9 -4 -12 -14 -5 -16 C-2 -17 0 -14 0 -12 C0 -14 2 -17 5 -16 C12 -14 9 -4 0 0Z" transform="rotate(${rotate})"/>`;
  return `<g fill="${C.green}" stroke="${C.outline}" stroke-width="2" stroke-linejoin="round">${leaf(0)}${leaf(120)}${leaf(240)}</g>`;
}
const leaf = (fill: string) =>
  `<path d="M0 -18 C11 -10 13 3 0 16 C-13 3 -11 -10 0 -18Z" fill="${fill}" stroke="${C.outline}" stroke-width="2" stroke-linejoin="round"/><path d="M0 -13 V20 M0 -4 l6 -5 M0 2 l-6 -5 M0 8 l6 -5" stroke="${C.orangeDark}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
const diya = () =>
  `${flame(0, -2)}<path d="M-16 -2 Q0 4 16 -2 Q13 10 0 11 Q-13 10 -16 -2Z" fill="${C.terracotta}" stroke="${C.outline}" stroke-width="2" stroke-linejoin="round"/><path d="M-10 4 h4 M-2 6 h4 M6 4 h4" stroke="${C.gold}" stroke-width="1.8"/>`;
/** The equinoxes: half the ring day, half night with its stars. */
const halves = (day: string) =>
  arc(90, 270, day) +
  arc(270, 450, C.night) +
  (
    [
      [25, 1.8],
      [60, 1.4],
      [330, 1.6],
    ] as const
  )
    .map(([degrees, radius]) => dot(...point(degrees), radius, C.cream))
    .join("");

/** Each festive day's mark, inside the 128 box but for what FAVICON_BOX leaves room for. */
const MARKS: Record<FestiveDay, () => string> = {
  // A clock's bezel at midnight, with fireworks.
  newYear: () =>
    ring() +
    [30, 60, 120, 150, 210, 240, 300, 330]
      .map((degrees) => {
        const [x0, y0] = point(degrees, 41);
        const [x1, y1] = point(degrees, 51);
        return `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${C.cream}" stroke-width="4"/>`;
      })
      .join("") +
    ticks(C.accent, "blr") +
    ticks(C.cream, "t") +
    sixteen() +
    at(16, 12, burst(C.pink, C.gold), 0.45) +
    at(114, 14, burst(C.blue, C.pink), 0.4),
  // A red lantern: gold caps, and a tassel from the bottom tick.
  lunarNewYear: () =>
    ring(C.red) +
    `<rect x="48" y="11" width="32" height="7" fill="${C.gold}"/><rect x="48" y="110" width="32" height="7" fill="${C.gold}"/>` +
    ticks(C.gold, "tlr") +
    `<path d="M64 100v20" stroke="${C.gold}" stroke-width="8"/>${dot(64, 122, 4.5, C.gold)}<path d="M64 124 l-5 9 M64 124 v10 M64 124 l5 9" stroke="${C.gold}" stroke-width="3"/>` +
    sixteen(),
  valentines: () =>
    `<path d="M64 118 C18 90 4 62 12 38 C20 14 50 10 64 30 C78 10 108 14 116 38 C124 62 110 90 64 118Z" fill="none" stroke="${C.red}" stroke-width="8" stroke-linejoin="round"/>` +
    ticks(C.pink) +
    sixteen(),
  // The ring in four colours of powder, and a few splashes.
  holi: () =>
    arc(225, 315, C.pink) +
    arc(315, 405, C.gold) +
    arc(45, 135, C.blue) +
    arc(135, 225, C.green) +
    ticks(C.pink, "t") +
    ticks(C.gold, "r") +
    ticks(C.blue, "b") +
    ticks(C.green, "l") +
    sixteen() +
    dot(18, 18, 3.5, C.gold) +
    dot(112, 24, 3, C.green) +
    dot(108, 110, 3.5, C.pink) +
    dot(20, 108, 3, C.blue) +
    dot(30, 8, 2.2, C.blue) +
    dot(120, 96, 2.2, C.gold),
  // A tulip grows from the top tick.
  womensDay: () =>
    ring(C.purple) +
    ticks(C.purple, "blr") +
    `<path d="M64 28 V18" stroke="${C.greenDark}" stroke-width="5"/>` +
    at(64, 12, tulip(C.pink)) +
    sixteen(),
  stPatricks: () =>
    ring(C.green) +
    ticks(C.green, "blr") +
    `<path d="M64 18v10" stroke="${C.green}" stroke-width="8"/>` +
    at(64, 11, shamrock()) +
    sixteen(),
  // Day and night alike; a sprout for the spring it brings in the north.
  marchEquinox: () =>
    halves(C.gold) +
    ticks(C.gold, "l") +
    ticks(C.night, "r") +
    ticks(C.accent, "b") +
    `<path d="M64 12v16" stroke="${C.accent}" stroke-width="8"/>` +
    at(
      64,
      4,
      `<g fill="${C.leaf}" stroke="${C.outline}" stroke-width="1.6"><path d="M0 4 C-3 -6 -12 -8 -15 -3 C-10 2 -5 5 0 4Z"/><path d="M0 4 C3 -6 12 -8 15 -3 C10 2 5 5 0 4Z"/></g>`,
    ) +
    sixteen(),
  // The ring becomes a crescent: the circle of radius 50 less one of radius 44 around 76,54, with a star in its mouth.
  ramadan: () =>
    `<path d="M56.48 14.58A50 50 0 1 0 111.26 80.3A44 44 0 1 1 56.48 14.58Z" fill="${C.gold}"/>` +
    ticks(C.gold) +
    `<polygon points="${starPoints(100, 34, 10, 4.2)}" fill="${C.gold}"/>` +
    sixteen(),
  // The plain mark, turned over (festive-mark--turned): the 16 reads 91.
  aprilFools: () => ring() + ticks() + sixteen(),
  // A painted egg.
  easter: () =>
    `<ellipse cx="64" cy="64" rx="46" ry="52" fill="none" stroke="${C.pastel}" stroke-width="8"/>` +
    `<ellipse cx="64" cy="64" rx="46" ry="52" fill="none" stroke="${C.pink}" stroke-width="8" stroke-dasharray="9 18"/>` +
    `<ellipse cx="64" cy="64" rx="46" ry="52" fill="none" stroke="${C.gold}" stroke-width="8" stroke-dasharray="9 18" stroke-dashoffset="-13.5"/>` +
    ticks(C.leaf) +
    sixteen(),
  // Beetroot pink, with dill on the ticks.
  saltibarsciai: () =>
    ring(C.beet) +
    ticks(C.green) +
    `<path d="M64 8 l-6 -6 M64 8 l6 -6 M64 120 l-6 6 M64 120 l6 6 M8 64 l-6 -6 M8 64 l-6 6 M120 64 l6 -6 M120 64 l6 6" stroke="${C.green}" stroke-width="3.5" stroke-linecap="round"/>` +
    sixteen(),
  // The sun: rays between the ticks.
  juneSolstice: () =>
    [45, 135, 225, 315]
      .map((degrees) => {
        const [x0, y0] = point(degrees - 7, 52);
        const [x1, y1] = point(degrees, 66);
        const [x2, y2] = point(degrees + 7, 52);
        return `<polygon points="${x0},${y0} ${x1},${y1} ${x2},${y2}" fill="${C.orange}"/>`;
      })
      .join("") +
    ring(C.gold) +
    ticks(C.orange) +
    sixteen(),
  // A wreath of leaves and flowers, and the fern flower on top.
  jonines: () => {
    let body = ring(C.green);
    for (let degrees = 0; degrees < 360; degrees += 20) {
      const [x, y] = point(degrees);
      body += `<ellipse cx="${x}" cy="${y}" rx="6.5" ry="3.2" fill="${C.leaf}" transform="rotate(${degrees + 120} ${x} ${y})"/>`;
    }
    for (const [degrees, fill] of [
      [30, C.cream],
      [100, C.gold],
      [160, C.blue],
      [205, C.red],
      [250, C.purple],
      [330, C.cream],
    ] as const) {
      const [x, y] = point(degrees);
      body += `<circle cx="${x}" cy="${y}" r="5" fill="${fill}" stroke="${C.outline}" stroke-width="1.4"/>`;
    }
    return (
      body +
      ticks(C.green) +
      `<polygon points="${starPoints(64, 4, 6.5, 2.4, 6)}" fill="${C.gold}" stroke="${C.outline}" stroke-width="1.2"/>` +
      sixteen()
    );
  },
  // </16>: the ring in eight bits, and the side ticks as angle brackets.
  programmersDay: () =>
    `<circle cx="64" cy="64" r="46" fill="none" stroke="${C.terminal}" stroke-width="8" stroke-dasharray="30.13 6" stroke-dashoffset="18"/>` +
    ticks(C.terminal, "tb") +
    `<path d="M24 50 L8 64 L24 78 M104 50 L120 64 L104 78" stroke="${C.terminal}" stroke-width="8" fill="none" stroke-linecap="square"/>` +
    sixteen(),
  // Day and night alike; a falling leaf for the autumn it brings in the north.
  septemberEquinox: () =>
    halves(C.orange) +
    ticks(C.orange, "l") +
    ticks(C.night, "r") +
    ticks(C.accent, "b") +
    `<path d="M64 14v14" stroke="${C.accent}" stroke-width="8"/>` +
    at(66, 4, leaf(C.red), 0.5, 35) +
    sixteen(),
  // A cup from above: the 16 on the coffee, the right tick its handle.
  coffee: () =>
    `<circle cx="64" cy="64" r="42" fill="${C.brown}"/>` +
    ring(C.cream) +
    ticks(C.cream, "tbl") +
    `<path d="M100 52 h12 a12 12 0 0 1 0 24 h-12" stroke="${C.cream}" stroke-width="8" fill="none"/>` +
    sixteen(),
  // Oil lamps lit around the ring.
  diwali: () =>
    ring(C.orange) +
    ticks(C.gold) +
    [45, 135, 225, 315]
      .map((degrees) => {
        const [x, y] = point(degrees);
        return at(x, y + 2, diya(), 0.82);
      })
      .join("") +
    sixteen(),
  // A carved pumpkin, the 16 glowing through.
  halloween: () =>
    `<g stroke="${C.orangeDark}" stroke-width="3"><ellipse cx="40" cy="68" rx="28" ry="44" fill="${C.orange}"/><ellipse cx="88" cy="68" rx="28" ry="44" fill="${C.orange}"/><ellipse cx="64" cy="68" rx="28" ry="47" fill="${C.orange}"/></g>` +
    `<path d="M62 24 C61 14 64 7 73 4" stroke="${C.green}" stroke-width="8" fill="none" stroke-linecap="round"/>` +
    ticks(C.orangeDark, "blr") +
    sixteen(C.glow, C.carved),
  // Marigolds, and magenta ticks for the papel picado.
  muertos: () => {
    let body = ring(C.marigold);
    for (let index = 0; index < 24; index++) body += dot(...point(index * 15), 5.4, index % 2 ? C.gold : C.marigold);
    return body + ticks(C.magenta) + sixteen();
  },
  // Eight candles and the shamash above them.
  hanukkah: () =>
    ring(C.blue) +
    ticks(C.cream) +
    [200, 218, 236, 254, 286, 304, 322, 340].map((degrees) => flame(...point(degrees, 58), 0.55)).join("") +
    flame(64, 4, 0.8) +
    sixteen(),
  // Party colours, and the top tick a candle.
  birthday: () =>
    ring(C.pink) +
    `<circle cx="64" cy="64" r="46" fill="none" stroke="${C.blue}" stroke-width="8" stroke-dasharray="12 24"/>` +
    `<circle cx="64" cy="64" r="46" fill="none" stroke="${C.gold}" stroke-width="8" stroke-dasharray="12 24" stroke-dashoffset="-12"/>` +
    ticks(C.accent, "blr") +
    `<rect x="58" y="8" width="12" height="20" fill="${C.cream}"/><path d="M58 14 l12 -4 M58 22 l12 -4 M58 28 l12 -4" stroke="${C.pink}" stroke-width="3"/>` +
    flame(64, 8, 1.05) +
    sixteen(),
  // A snowflake: icy ticks with branches, and four more arms.
  decemberSolstice: () =>
    ring(C.icy) +
    ticks(C.icy) +
    [45, 135, 225, 315]
      .map((degrees) => {
        const [x0, y0] = point(degrees, 50);
        const [x1, y1] = point(degrees, 62);
        return `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${C.icy}" stroke-width="6"/>`;
      })
      .join("") +
    `<path d="M64 13 l-7 -7 M64 13 l7 -7 M64 115 l-7 7 M64 115 l7 7 M13 64 l-7 -7 M13 64 l-7 7 M115 64 l7 -7 M115 64 l7 7" stroke="${C.icy}" stroke-width="4" stroke-linecap="round" fill="none"/>` +
    sixteen(),
  // A holly wreath with a red bow.
  christmas: () => {
    let body = ring(C.green, 10);
    for (let index = 0; index < 16; index++)
      body += dot(...point(index * 22.5 + 11), 5.4, index % 2 ? C.leaf : C.green);
    for (const degrees of [20, 75, 160, 200, 250, 290, 340]) {
      const [x, y] = point(degrees, 49);
      body += `<circle cx="${x}" cy="${y}" r="3.4" fill="${C.red}" stroke="${C.outline}" stroke-width="1"/>`;
    }
    return (
      body +
      ticks(C.gold, "tlr") +
      `<g fill="${C.red}" stroke="${C.outline}" stroke-width="1.6" stroke-linejoin="round"><path d="M64 108 C52 96 42 102 45 112 C47 118 57 116 64 108Z"/><path d="M64 108 C76 96 86 102 83 112 C81 118 71 116 64 108Z"/><path d="M62 110 L54 128 L59 126 L62 130 L65 112Z"/><path d="M66 110 L74 128 L69 126 L66 130 L63 112Z"/><circle cx="64" cy="108" r="5"/></g>` +
      sixteen()
    );
  },
};

/** The mark's drawing for `day`, or the plain mark, without its <svg>. */
export function markBody(day: FestiveDay | null): string {
  return day ? MARKS[day]() : ring() + ticks() + sixteen();
}

// SVG's own defaults, for what the drawing doesn't set: a page's rules for its icons (Frag16 Server outlines every
// <svg> in currentColor, with round caps) reach an inline SVG's shapes through inheritance, and these come first.
const DEFAULTS = 'fill="#000" stroke="none" stroke-width="1" stroke-linecap="butt" stroke-linejoin="miter"';

/** The mark as an inline <svg> `size` pixels square, for a page; April Fools' is turned by its stylesheet. */
export function markSvg(day: FestiveDay | null, size: number): string {
  const turned = day === "aprilFools" ? " festive-mark--turned" : "";
  return `<svg class="festive-mark${turned}" viewBox="0 0 128 128" width="${size}" height="${size}" aria-hidden="true" focusable="false"><g ${DEFAULTS}>${markBody(day)}</g></svg>`;
}

/** The mark as an SVG file, for a tab icon: all of it in view, and April Fools' turned in the drawing itself. */
export function faviconSvg(day: FestiveDay | null): string {
  const box = day && day !== "aprilFools" ? FAVICON_BOX : "0 0 128 128";
  const body = day === "aprilFools" ? `<g transform="rotate(180 64 64)">${markBody(day)}</g>` : markBody(day);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>`;
}

/** The tab icon for `day` as a data: URL, for a <link rel="icon">. */
export function faviconHref(day: FestiveDay | null): string {
  return `data:image/svg+xml,${encodeURIComponent(faviconSvg(day))}`;
}
