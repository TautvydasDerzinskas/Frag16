// Side profiles measured against the buy menu's gfx/vgui pictures. Fit each gun proportionally into a
// 32-unit-high strip, limiting the longest rifles to 114 units. Keep fine markings lighter than the contour.
import type { InventoryIcon } from "@/lib/game/match/inventory";

type Outline = [width: number, contour: string, detail?: string];

const outlines: Record<InventoryIcon, Outline> = {
  glock18: [
    61,
    "M3 6h5V5h42V4h1v1h2l.5 6-3.5 1.5v4l5 8 2.5 6-1 1h-2l1 2.5h-9l-.5-2h-3v-3L38.5 19l-3 1H26l1-2v-3l-2-1.5H10L8 12V9H3zM27 14h8l3 5M33 14q2 2 0 4",
    "M8 6v3.5h44M28 5v2.5h8V5M42 6v3m3-3v3m3-3v3M40 13h7l1 4 6 9 1 4H45zM45 32h10",
  ],
  usp: [
    55,
    "M3 6h4l1-2h2v1h30l1-1h4V3h1l3 6 1 1v3l-4 1.5-1 2.5q4 6 7 16l-14 2 1-3-4-12-3-1-5 1-5-1-2.5-6H7V9H3zM20 13h13l2 4-3 2M28 13l1.5 3.5L28 18",
    "M7 6v3.5h42M23 5v2.5h7V5M8 11h13m19-5 1 3m2-3 1 3m2-3 1 3M35 13h7l2 5q4 7 5 13l-10 1",
  ],
  p228: [
    50,
    "M3 5l1-1h34l1-1 3 3h1l-1 2 4 5q-5 1-4.5 4.5Q47 25 47 33l-2 2h-8l-3-1v-3l-3.5-10H24l-7-1.5-1.5-6-4-1.5H3zM16 13.5h12l2 4.5-2 2.5M23 14l3.5 3.5-1 2",
    "M3 7h22l1-2m-19 2v5M6 9h35M31 5l1 3m2-3 1 3m2-3 1 3M34 32l12 1M41 12h-5q-6 4-2 8l4 10M28 9l2 4",
  ],
  deagle: [
    62,
    "M3 6h2l2-2 1 2h18V5h16l1-1h5V3h2l4 6v2l2 1-1 1 4 1.5Q50 14 51 20l4 8 .5 6H42l.5-2-3-11H31v-5l-4-2H6l-3-4zM31 16l1-1.5h7l.5 6.5M35 15q2 2 0 4",
    "M3 10h32V5M10 6v1h11V6M6 12.5h48M37 8l2 4m1-4 2 4m1-4 2 4M45 6h5l-1 2-4 1zM41 16h8v4l4 9v3h-9",
  ],
  fiveseven: [
    53,
    "M3 5l1-2 2 1.5h12L20 4l1 1h8l1-1h12l2-1 2 1.5 3.5 7.5q-1 2-4 2.5-2 1 0 4Q49 24 50 34H35.5l1-2Q34 25 34 21l-1-1h-8q-5 0-4-7l-4-1H7l-1-2H3zM21 13h10q4 2 1.5 7M28.5 13q1 3-1.5 5",
    "M6 10h11l1 2M20 8v2h11l2 2m-12-7v1.5h8V5M35 5v4l2 2h10M35 16q9 1 10 8l2 9M36 21l4 12",
  ],
  // Both Elites face inward. The second pistol mirrors the first around the centre of the slot.
  elite: [
    93,
    "M43 13H31q-4 1-4 6l-3 1h-6q-3 4-5 10l1 3-10-2q-2-1-1-5l6-10q1-2-5-3.5L7 10l-1-.5 6-4.5 2 1h8v1h18V6h3zM28 14h-9l-2 5 1 1m4-6q-1 3 1 4",
    "M7 10h36M13 7h8m1 3 2 2h5m-18 0h7L12 30l-8-1m6-17v-2m3 2v-2m3 2v-2",
  ],
  m3: [
    117,
    "M3 10h4l1-2h3v2h39l2-1h10l1-3 4 1v2h6l7 3.5 34 3-1 17-31-13-1 2 4 9-9 2 2-3-5-9h-6l-4-4H42l-2 1H28l-4 3H7v-3h11v-2H5v-2.5h13V12H3zM63 17h10v4m-3-4 1 2",
    "M18 12v6M20 12h30v5m-23-4v4m4-4v4m4-4v4m4-4v3M53 12h13M75 10l-2 7m38-1-1 15",
  ],
  xm1014: [
    117,
    "M3 10h2l1-2h3l1 2h45V8.5h20l2-2h2l1 3 4 1 1-1 20 2v3l-3 3 7 2v-8h4.5v15l-5-1 .5-4-17-4 .5 2H90l-2 2 4 8-9 2 1-2-4-8h-7l-4-4H30v-1H12l-1-1.5 1-1.5h18v-1H3zM69 17h10l1 4m-4-4q2 2 1 3M85 11l4 3 13 3",
    "M30 13h25v4m-15-3v2m4-2v2m4-2v2M55 10v3m2-1h17M84 10l-4 7m29 2v2",
  ],
  mac10: [
    63,
    "M3 12h10V6l4 2h4V6h3v2h15V7l12-1 4-3 3 2v12l2 5h-5v-4h-9l-4 4 2 8v5H34V23l-2 2h-6l-2-2v-5H13v-4H3zM24 18h10v5m-5-5q2 2 .5 4M39 8h16l-1-3m1 3v10",
    "M13 14h30l6-6M33 10h8v3h-8zM34 18h8v4M35 30h8m-6 0v5M13 18q-3 9-1 15 3-4 1-15",
  ],
  tmp: [
    100,
    "M3 8l1-1h40l3 1h5l2-3h34l2-1h6l1 10-13 2q-1 3 1 9v8H75v-7l-2-6h-6l-4-3-3-1-1 3q2 5-1.5 14l-5.5-1 1-9 3-5-1-3h-5l1-3h-4l-3 1H4l-1-1zM63 17l2-2.5h9l-1 5.5m-4-5q2 2.5 0 4",
    "M44 7v6m3-5v4m5-4-1 4M55 15l5 1M74 15l10 1M75 7h10v3H75zM76 22h5m-5 3h6m-6 3h6M53 27l5 1m-5 2 5 1",
  ],
  mp5navy: [
    82,
    "M3 9h7V7H8V4h1v2h39l1-2h3l1 1.5h5l3 3V10h13l1-4 2 1v6l2 7h-2l-3.5-8H61l-3 3h-5l-1.5 3L57 26l-6 3.5L47.5 21 46 22.5h-5L39 18h-3q-1 8-9 17l-2-2Q32 24 32 13h-2L3 10.5zM39 18h7l1.5 3M44 18v2.5",
    "M10 7h20v6m2 0h4v5m-4-3 4 2M31 9h23v6m-17-3h23M45 15h5m-4 3h5m10-8v2",
  ],
  ump45: [
    73,
    "M3 9h3V6h1l1-3h1l1 3h13V5h16V3.5h3l2 2 6 3h20V19h-3L47 12h-5l-2.5 2v2l4 6.5-5 2.5-3-8-1 1.5H29l-1-2H25L20.5 35l-4-1 4.5-21-3-1H12v12H9.5V12H7l-1-2H3zM28 16.5V15h7l.5 2m-2.5-2v2M51 10h5v3.5h-1l-4-1.5zM57 10h10v7l-9-3z",
    "M6 10h14m-11-2h7M22 8h6v2h-6zM39 6h5v6M25 16l-4 14m.5-11h2m-3 4h2m-3 4h2M10 14h2",
  ],
  p90: [
    87,
    "M3 18h8v-6l2-7 2 2 4-4h8l2 2 5 1 4 8h20l2-1h24v18.5H60L51 35h-6l-7-2.5-3-2.5-5-1.5.5 6H24l-5-2-3-7h-4v3h-2v-8H3zM16 17h3v-3h14l-2-4-7 2h-8zM23 23l6-1 2 3-1 2-4 2h-3q-3-3 0-6zM42 22h8q3 3 0 6l-4 1.5-5-2.5q-2-3 1-5z",
    "M12 20h23v-3H19m14-3v3m5-3v3h20v-3M15 8h13l3 2M60 14v17M50 22h33m-49 5 3-2",
  ],
  galil: [
    117,
    "M3 12h22V5h2v4h29l1-2v2h19l1-3 3 2v1l5 3 28.5 1-1.5 13-3-1-10-8-18-.5v3L84 28l-4 1.5L78 22l-3-3-1 1.5h-7L65.5 34 58 32l1-16H26l-4 1v-3h3v-1H3zM67 20.5V16h8v3m-5-3v2.5M87 16.5v-2h23v9l-11-7z",
    "M27 10v2h8v4M39 12h11m-4 4v-2h10M53 9v7M66 11h10l2 2M62 18l-1 13m4-13-1 13M87 13v3",
  ],
  famas: [
    108,
    "M3 15h18l1-1V5l2-2h44l1.5 3v6h20l3-2h11l1 15-2 2h-5l-15-5-7 4h-3l-2-5-5-2-5 2q4 5 5 12l-4 2-5-10-2 .5h-5L48 21H23l-1-4H3zM26 12h39V7l-2-1H28l-2 2zM48 21h13m-4 0 1 4M54 21l.5 2.5",
    "M22 15.5h32l5-3 5 2h6v-2M28 20v-1m5 1v-1m5 1v-1m5 1v-1M53 16v4m19-4 6 3h7m-13 1h8M100 11v15",
  ],
  ak47: [
    113,
    "M3 9h2V4l3 5h7l5-2 1-1.5h9l1-1h13l1-1h3l2 1.5h1V3h1l1 2h26l2.5 2.5V9l9 1 2-1 17 2-1.5 10-26.5-8-2 3 4 8-6 2-1-4-3-5H64v-4h-1q-1 13-12.5 21.5l-4-6Q56 21 55 13h-5l-2 1-5-2H31l-1-2H3zM15 10h15M64 13h10v4m-4-4 1 2.5",
    "M30 6v4m1-3h13l1-3M50 5v8m2-4h28m-19-2h18m2 2v4M59 14q-1 10-10 17m25-17h6",
  ],
  m4a1: [
    118,
    "M3 10.5h22v.5h15V5h2l4 5h19l3-1V6l2-1h12l1 2 2-3 3 5 3 1 4 1h20l-.5 10-10-3H100v-3h-5l-1-2H90l-2 4v4l6 9-7 1-5-8-6-1-3 11.5-7-2 2.5-8V17l-2-2H46v-2H25v1H3zM46 10v1h-6M68 9h20M76 22v-4h7l-1 5m-2-5q2 2 0 3",
    "M25 11v2m24-3v4m4-4v4m4-4v4m4-4v4M69 12h9m-11 3h21M69 21l7 1m-4 1-2 9M95 11v4m6-1h13",
  ],
  sg552: [
    113,
    "M3 13.5h16.5V8H22v3h33l-3-7 6 1h6V3h2v2h6l1 1h4v3h-7v2h6l3 2 2-1h19l2 1.5h8l-1 9 1 9-22-12H74l-1 3 5 9-6 2.5-4-9H61L59 20q0 7-4 15l-8-2q3-8 3-13l-6-1.5-22-1-1-2H3zM55 10h15M59 20h9v5m-3-5v3M93 18h10v-2h2v9z",
    "M22 11v6M25 12h8m12 0v6m4-4h14l1-3m-17 5h28m-25 3h8m-4 3-3 11M80 13l4 6M58 6v3m12-3v3",
  ],
  aug: [
    101,
    "M3 11h33l8-5V4h15l1-1h8v3H56l-4 5h46l-2 18.5h-8l-2-6-10-4-2.5 15-8-2L69 19l-1-2-8-1-2 3 4.5 11h-9L42 16h-6l-1 4 1 7h-4l1-11 2-2h-5v-1H3zM36 11h16m-8-5h12M42 16h18m-13 0-1 3M51 16v3h3l3.5 9.5H53",
    "M10 11v2m20-2v2m7 1h60M69 19l7 .5m-8 5 7 .5m-8 4 7 1",
  ],
  scout: [
    120,
    "M3 14.5h23l2-1h30V12l-3-1h-6V8h6l3 1.5h13l1-1h7v3h-9v2h9l8 5.5 5-1 3-2 19-1 2 15h-7l-2-4H96l-7 2-6-6-4 2.5H62l-3-4.5-35-1 2-3H3zM58 12h12m-12 1.5h12M73 20h7l1 3m-4-3 1 2-1 2m-4-4 2 4M98 18h10v1l-9 2z",
    "M52 16H34q-3 2 0 2h18zM55 19l-2-5m12 2h10m-3 4H59M87 19l4 7m18-10 2 13",
  ],
  awp: [
    120,
    "M3 15.5h4V13l2 2.5h48l2-1.5v-2l-5 2h-7V8h7l5 2h6V8h3v2h7l1-1h9v4h-9l-2-1v2.5h7l3 3.5h9l2-2h15v2h5.5l1 12h-11l-2-4h-5l-10 4.5H85l-3-5h-6l-1.5 2-8.5-1V23l-9-2H39v2h12v1H34l1-5h3v-1.5H3zM59 12h15m-15 2h15M75 26v-4h6l1 3.5m-3-3.5v2M85 20l5 6 4-2-2-4z",
    "M38 17h20l2-1h14M75 15l4 3m-4 4H65m-5-12v2m8-2v2m42 6 1 11M35 21h4",
  ],
  g3sg1: [
    120,
    "M3 15h17v-2H19l1-3h1v3h47v-3l-6-1-2 1h-7V5h7l3 1h3V4h3v2h11l2-1h6v4H78v2l2-1h3l2 3h3l5 3h23.5v13L93 20H82l-2 2 6 8.5-5 2.5-4-8-2 1.5h-5l-2-4H66l-.5 11-8-1 1-14-38-1V16H3zM68 10h10m-10 3h10v-2M68 22h8l1 3m-3-3v2.5",
    "M50 13v5m8-5v5h26m-26-2h26m-22 5-1 11M84 13v6M72 20h3",
  ],
  sg550: [
    120,
    "M3 14.5h27V12l2-1h23V6h6l6 1h13l3-1h9v4H81v1.5h12l4 2 1-1.5 14-.5 1 2h1V10h3v14h-3v2h-7l-2.5-6-6-1.5H90l-1 2L92 30l-2 2h-3l-2-2v-7h-6l-2-4q0 6-3 12.5l-7-2L70 19l-5-1H38l-8-1v-.5H3zM55 11l14 1v-2h12M38 18v2h25v-2M77 19h8v4m-3-4 1 2",
    "M33 12v5m3-4h17m13-1v5m3-3h12l1-2m-15 4h22m-19 2h7m-4 3-3 9M90 12v6m7-5 2 5m15-5v11",
  ],
  m249: [
    98,
    "M3 11h12V4h2l3 7h29V6l1-1h11v2H50v3h21l1-2 3-1.5L79 8l1 2h6v7h9v1.5h-9V21h-9l-1 3 6 8.5-7 2.5-4-9H62v-5l-1-1v10H51V19l-2 1H33l-1-2h-4v-2H12v-1h3v-2H3zM62 21h9v5m-4-5q2 2 0 3.5",
    "M15 11h5v5m0-4h21l4 4h5V10m2 2h8m-8 3h8m-9 3h10V10m-6 1v6m5 1h3l1 2m4-3h18",
  ],
  knife: [
    79,
    "M2 20Q16 13 32 13h12l2-4h3l1 5h22l4 3v6H50l-1 5h-3l-3-5q-5-2-10 0L17 25Q9 25 2 20zM44 13l1 11m5-10v9m5-9v4m5 1v4m5-9v4m5 1v4",
  ],
  grenade: [
    32,
    "M12 12h10l4 4q5 9-5 17h-9Q3 26 7 17zM7 20h20m-16-8 1-5h10v5M5 26V15L11 4h13v3M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0",
  ],
  flashbang: [
    53,
    "M5 13h31v17H5l-2-3V16zM8 13v17m24-17v17m4-14h7v10h-7m5-10 2-6H23l-9 2m35-4a5 5 0 1 1-10 0 5 5 0 0 1 10 0M14 18h3m5 0h3m-11 7h3m5 0h3",
  ],
  smokegrenade: [
    54,
    "M4 13h32l2 3v11l-2 3H4l-2-3V16zM7 13v17m26-17v17m5-14h6v10h-6m4-10 2-6H25l-9 2m34-4a5 5 0 1 1-10 0 5 5 0 0 1 10 0M13 16v11m14-11v11",
  ],
  c4: [
    44,
    "M4 10h36v22H4zM9 10V6h12v4m4 0q1-12 10-4l2 4M10 11v20m24-20v20M15 14h14v5H15zm1 9h1m4 0h1m4 0h1m-11 4h1m4 0h1m4 0h1",
  ],
  nvg: [
    48,
    "M4 17V9h12l3-4h10l3 4h12v8M21 21h6m-6 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0m24 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0M16 21a4 4 0 1 1-8 0 4 4 0 0 1 8 0m24 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  ],
};

const line = {
  "aria-hidden": true,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.65,
  strokeLinejoin: "round",
  strokeLinecap: "round",
} as const;

export function WeaponIcon({ icon }: { icon: InventoryIcon }) {
  const [width, contour, detail] = outlines[icon];
  const profile = (
    <>
      <path d={contour} />
      {detail && <path d={detail} strokeWidth={1.2} opacity={0.8} />}
    </>
  );
  return (
    <svg {...line} viewBox={`0 0 ${width} 38`}>
      {profile}
      {icon === "elite" && <g transform={`translate(${width} 0) scale(-1 1)`}>{profile}</g>}
    </svg>
  );
}

export function AmmoIcon() {
  return (
    <svg {...line} viewBox="0 0 16 18">
      <path d="M2 16V6l2-4 2 4v10zM10 16V6l2-4 2 4v10zM2 12h4m4 0h4" />
    </svg>
  );
}
