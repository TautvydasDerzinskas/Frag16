// The README art's drawn parts as SVG, in Retro Panel's colours (packages/theme/scss/_tokens.scss): the bevelled edge,
// the caption bar with its progress bar and pips, the browser's and the apps' title bars, and the cards' captions.
// Every size is in the image's own pixels: README pixels times `scale`.
import type { Box } from "./layout";
import type { Frame, Icon, System } from "./sections";

export const COLORS = {
  bg: "#3e4637",
  panel: "#4c5844",
  hi: "#8c9a80",
  lo: "#292e24",
  innerHi: "#6b7a60",
  text: "#e2e8db",
  text2: "#cbd3c1",
  muted: "#a3ad99",
  dim: "#7f8877",
  accent: "#c4b550",
  accentText: "#d2c35c",
  onAccent: "#1e2119",
  sel: "#958831",
  bright: "#f4f0dc",
} as const;

const UI = "Tahoma, Verdana, DejaVu Sans, sans-serif";
const TITLE = "Verdana, Tahoma, DejaVu Sans, sans-serif";

/** Text made safe for SVG. */
export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const svg = (width: number, height: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;

/** The panel's bevelled edge round a `width` by `height` image, `edge` pixels thick: light above and left, dark below. */
export function bevelSvg(width: number, height: number, edge: number): string {
  return svg(
    width,
    height,
    `<rect width="${width}" height="${height}" fill="${COLORS.bg}"/>` +
      `<path d="M0 0H${width}V${edge}H${edge}V${height}H0Z" fill="${COLORS.hi}"/>` +
      `<path d="M${width} ${height}H0V${height - edge}H${width - edge}V0H${width}Z" fill="${COLORS.lo}"/>`,
  );
}

export type Caption = {
  width: number;
  height: number;
  scale: number;
  label: string;
  tag?: string | undefined;
  text: string;
  color?: string | undefined;
  /** The pips: one a slide, the current one lit. */
  count: number;
  current: number;
  /** The progress bar along its top, 0 to 1. */
  progress: number;
};

/** The slideshow's caption bar: its progress bar, the slide's label, tag and sentence, and a pip for every slide. */
export function captionSvg(c: Caption): string {
  const s = c.scale;
  const pip = { width: 10 * s, height: 4 * s, gap: 3 * s };
  const pipsStart = c.width - 12 * s - c.count * pip.width - (c.count - 1) * pip.gap;
  const pips = Array.from({ length: c.count }, (_, i) => {
    const x = pipsStart + i * (pip.width + pip.gap);
    const fill = i === c.current ? COLORS.accent : i < c.current ? COLORS.sel : COLORS.lo;
    const stroke = i <= c.current ? "none" : COLORS.innerHi;
    return `<rect x="${x}" y="${16 * s}" width="${pip.width}" height="${pip.height}" fill="${fill}" stroke="${stroke}" stroke-width="${s}"/>`;
  }).join("");
  const bar = 3 * s;
  const filled = Math.round(c.width * Math.min(1, Math.max(0, c.progress)));
  const tag = c.tag
    ? `<tspan dx="${8 * s}" font-weight="normal" font-size="${11 * s}" fill="${COLORS.muted}">· ${escapeXml(c.tag)}</tspan>`
    : "";
  return svg(
    c.width,
    c.height,
    `<defs><pattern id="seg" width="${8 * s}" height="${bar}" patternUnits="userSpaceOnUse">` +
      `<rect width="${6 * s}" height="${bar}" fill="${COLORS.accent}"/></pattern></defs>` +
      `<rect width="${c.width}" height="${c.height}" fill="${COLORS.panel}"/>` +
      `<rect width="${c.width}" height="${bar}" fill="${COLORS.lo}"/>` +
      (filled > 0 ? `<rect width="${filled}" height="${bar}" fill="url(#seg)"/>` : "") +
      `<text x="${12 * s}" y="${22 * s}" font-family="${UI}" font-size="${13 * s}" font-weight="bold" fill="${c.color ?? COLORS.accentText}">${escapeXml(c.label)}${tag}</text>` +
      `<text x="${12 * s}" y="${40 * s}" font-family="${UI}" font-size="${12 * s}" fill="${COLORS.text2}">${escapeXml(c.text)}</text>` +
      pips,
  );
}

/** A card's caption: a small line over its title, and an arrow to follow it. */
export function cardCaptionSvg(width: number, height: number, scale: number, kicker: string, title: string): string {
  const s = scale;
  const button = 24 * s;
  const bx = width - 12 * s - button;
  const by = (height - button) / 2;
  return svg(
    width,
    height,
    `<rect width="${width}" height="${height}" fill="${COLORS.panel}"/>` +
      `<rect width="${width}" height="${s}" fill="${COLORS.lo}"/>` +
      `<text x="${12 * s}" y="${19 * s}" font-family="${UI}" font-size="${9 * s}" font-weight="bold" letter-spacing="${1.2 * s}" fill="${COLORS.accentText}">${escapeXml(kicker.toUpperCase())}</text>` +
      `<text x="${12 * s}" y="${40 * s}" font-family="${TITLE}" font-size="${16 * s}" font-weight="bold" fill="${COLORS.bright}">${escapeXml(title)}</text>` +
      `<rect x="${bx}" y="${by}" width="${button}" height="${button}" fill="${COLORS.onAccent}"/>` +
      `<path d="M${bx} ${by + button}V${by}H${bx + button}" fill="none" stroke="${COLORS.hi}" stroke-width="${s}"/>` +
      `<path d="M${bx + 9 * s} ${by + 7 * s}L${bx + 17 * s} ${by + 12 * s}L${bx + 9 * s} ${by + 17 * s}Z" fill="${COLORS.accent}"/>`,
  );
}

const lights = (x: number, cy: number, r: number, gap: number): string =>
  ["#ff5f57", "#febc2e", "#28c840"]
    .map((fill, i) => `<circle cx="${x + r + i * (2 * r + gap)}" cy="${cy}" r="${r}" fill="${fill}"/>`)
    .join("");

const TITLE_BARS: Record<System, { fill: string; font: string; weight: string }> = {
  Windows: { fill: "#1f2a33", font: `Segoe UI, ${UI}`, weight: "normal" },
  macOS: { fill: "url(#mac)", font: `Helvetica Neue, ${UI}`, weight: "bold" },
  Linux: { fill: "#303030", font: `Ubuntu, Cantarell, ${UI}`, weight: "bold" },
};

function barBody(frame: Frame, x: number, y: number, width: number, bar: number): string {
  if (frame.kind === "screen" || bar === 0) return "";
  const mid = y + bar / 2;
  if (frame.kind === "browser") {
    const pill = { x: x + bar * 2.6, height: bar * 0.62 };
    return (
      `<rect x="${x}" y="${y}" width="${width}" height="${bar}" fill="#2b2f27"/>` +
      [0, 1, 2]
        .map((i) => `<circle cx="${x + bar * (0.55 + i * 0.55)}" cy="${mid}" r="${bar * 0.15}" fill="#5d6357"/>`)
        .join("") +
      `<rect x="${pill.x}" y="${mid - pill.height / 2}" width="${width * 0.5}" height="${pill.height}" rx="${pill.height / 2}" fill="${COLORS.onAccent}"/>` +
      `<text x="${pill.x + bar * 0.45}" y="${mid + bar * 0.13}" font-family="${UI}" font-size="${bar * 0.36}" fill="${COLORS.muted}">${escapeXml(frame.address)}</text>`
    );
  }
  const look = TITLE_BARS[frame.os];
  const size = bar * 0.4;
  const title = escapeXml(frame.title);
  const head =
    `<rect x="${x}" y="${y}" width="${width}" height="${bar}" fill="${look.fill}"/>` +
    `<g font-family="${look.font}" font-size="${size}" font-weight="${look.weight}" fill="#d7ddd0">`;
  if (frame.os === "Windows") {
    return (
      head +
      `<text x="${x + bar * 0.45}" y="${mid + size * 0.35}">${title}</text>` +
      `<text x="${x + width - bar * 0.5}" y="${mid + size * 0.35}" text-anchor="end" font-size="${bar * 0.34}" letter-spacing="${bar * 0.5}" fill="#c2c8bb">─ ☐ ✕</text></g>`
    );
  }
  const centred = `<text x="${x + width / 2}" y="${mid + size * 0.35}" text-anchor="middle">${title}</text></g>`;
  if (frame.os === "macOS") return head + centred + lights(x + bar * 0.4, mid, bar * 0.19, bar * 0.24);
  const r = bar * 0.3;
  return (
    head +
    centred +
    `<circle cx="${x + width - bar * 0.55}" cy="${mid}" r="${r}" fill="#4a4a4a"/>` +
    `<text x="${x + width - bar * 0.55}" y="${mid + r * 0.36}" text-anchor="middle" font-family="${UI}" font-size="${r}" fill="#d7ddd0">✕</text>`
  );
}

/**
 * Under a framed picture on its stage, `width` by `height`: its hard shadow, its bevelled border and its bar. `box` is
 * the frame, bar and picture together.
 */
export function chromeSvg(width: number, height: number, scale: number, frame: Frame, box: Box, bar: number): string {
  const s = scale;
  const shadow = `<rect x="${box.x + 3 * s}" y="${box.y + 3 * s}" width="${box.width}" height="${box.height}" fill="#000" fill-opacity="0.3"/>`;
  const border =
    `<rect x="${box.x - s}" y="${box.y - s}" width="${box.width + 2 * s}" height="${box.height + 2 * s}" fill="${COLORS.lo}"/>` +
    `<path d="M${box.x - s} ${box.y + box.height}V${box.y - s}H${box.x + box.width}V${box.y}H${box.x}V${box.y + box.height}Z" fill="${COLORS.hi}"/>`;
  const mac = `<defs><linearGradient id="mac" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3b3d3a"/><stop offset="1" stop-color="#31332f"/></linearGradient></defs>`;
  return svg(width, height, mac + shadow + border + barBody(frame, box.x, box.y, box.width, bar));
}

/** Over Frag16 Server's own top bar on macOS, which leaves room for them: the window's lights, scaled with it. */
export function insetLightsSvg(width: number, height: number, picture: Box): string {
  const unit = picture.width / 1060;
  return svg(width, height, lights(picture.x + 14 * unit, picture.y + 19 * unit, 6 * unit, 8 * unit));
}

/** The signs on the guide cards, drawn on a 24-unit grid with round 2-unit strokes. */
const ICONS: Record<Icon, string> = {
  lock: '<rect x="5" y="11" width="14" height="10" rx="1.5"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/><path d="M12 15v2.5"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/><path d="M12 3v2"/>',
};

/** A card's sign in the middle of its picture: gold on a bevelled tile, `width` by `height` pixels in all. */
export function iconSvg(width: number, height: number, scale: number, icon: Icon): string {
  const tile = 64 * scale;
  const x = (width - tile) / 2;
  const y = (height - tile) / 2;
  const unit = (40 * scale) / 24;
  return svg(
    width,
    height,
    `<rect x="${x + 3 * scale}" y="${y + 3 * scale}" width="${tile}" height="${tile}" fill="#000" fill-opacity="0.3"/>` +
      `<rect x="${x}" y="${y}" width="${tile}" height="${tile}" fill="${COLORS.panel}"/>` +
      `<path d="M${x} ${y + tile}V${y}H${x + tile}" fill="none" stroke="${COLORS.hi}" stroke-width="${2 * scale}"/>` +
      `<path d="M${x + tile} ${y}V${y + tile}H${x}" fill="none" stroke="${COLORS.lo}" stroke-width="${2 * scale}"/>` +
      `<g transform="translate(${x + 12 * scale} ${y + 12 * scale}) scale(${unit})" fill="none" stroke="${COLORS.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[icon]}</g>`,
  );
}
