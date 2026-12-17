// Left-facing profiles. Each path includes the details that distinguish guns in the same slot at HUD size.
// Coordinates share a baseline and stroke weight, with shorter items cropped to their own width.
import type { InventoryIcon } from "@/lib/game/match/inventory";

type Outline = [width: number, path: string];

const scope = "M43 10V4h7l4 2h13l4-2h6v6h-6l-4-1H54l-4 1zM57 9v4m9-4v4";
const rail = "M43 11V8h4l3-4h21v7M52 11l2-4h12v4";
const outlines: Record<InventoryIcon, Outline> = {
  ak47: [
    106,
    "M2 14h10V8h3l3 5h9l5-4h15l3-3h4v3h15l5 4 25-2 5 2v13h-6L76 18h-6l4 12-6 2-6-12H50q-1 9-9 16l-7-4q7-6 8-14H26v-2H2zM27 13h20v5m1-5h21M53 20q4 8 10 1m-6-1 1 3M41 19h8",
  ],
  m4a1: [
    104,
    "M2 14h7v1h12l3-8h2v5h17l3-2h24v3h9l3-2h19v16h-4l-16-8H69l4 11-7 2-5-12h-9l-3 15-8-2 3-15H24v-1H2zM25 12v6m4-6v5m4-5v5m4-5v5m4-5v5M46 15h18m-12 5q3 8 10 1m-6-1v3m22-10v5" +
      rail,
  ],
  aug: [
    96,
    "M2 14h18l3-3h13l6-3h23l2 3h23l4 5v10l-6 1-13-6h-6l-3 13-7-2 1-12h-7l-4 9H35l-4-8 4-4H2zM26 17l-3 12 5 1 4-13M36 17q-7 10 6 9l2-8zm3 1 1 3M44 8l5-5h16v3H52l-2 2m4 8h26",
  ],
  sg552: [
    100,
    "M2 14h14V9h3l3 3h19l4-2h24l4 4 21-4 4 2v15h-4l-18-8h-9l4 10-6 2-5-11h-9l-4 14-8-2 4-14H21v-2H2zM23 15h17m5 0h19M52 20q3 7 9 1M45 10l5-6h16v4H54l-2 2m28 6 13-3v8z",
  ],
  galil: [
    104,
    "M2 15h15l2-6h3v3h16l3-4h29l5 5 22-2h4v16h-4l-21-9h-8l5 12-6 2-6-12H50q0 8-7 15l-8-3 6-14H22v-1H2zM25 15h14m4-3h25m-13-4v8h14M52 20q2 7 10 2m17-7 17-1v9z",
  ],
  famas: [
    96,
    "M2 15h17l3-4h5l4-7h38l5 6h15l4 5v12h-5l-16-5h-5l-2 12-7-1 1-12H48l3 10-7 1-5-11H26l-7-4H2zM31 11l3-4h32l3 4zM28 15h36m-33 6q3 7 10 2m-5-2v3m38-10h13",
  ],
  awp: [
    110,
    "M2 14h31l5-2h39l6 1 16-2 9 2v14h-8l-7-3H81l-9-5 4 10-7 2-6-11h-7v7h-9v-7H35l-4-3H2zM58 20q1 6 7 2m-25-6h36m6 0h12v4H82zM36 20l-7 10m8-10 2 9" +
      scope,
  ],
  scout: [
    106,
    "M2 15h27l5-3h44l3 3 19-4 4 2v12l-4 1-23-6h-7l3 6-5 2-6-9h-8v4h-8v-4H33l-4-2H2zM37 15h34M56 19q2 6 8 2" + scope,
  ],
  g3sg1: [
    110,
    "M2 14h15l2-5h3v4h17l3-2h35v3l24-4 6 2v15h-5l-23-8h-7l4 11-7 2-6-12H53l-1 13-9-1 1-13H24l-4-3H2zM25 16h14m5-1h27M55 20q2 7 9 1m-35-2-7 10" +
      scope,
  ],
  sg550: [
    110,
    "M2 15h21l2-5h3l2 3h47l4 1 22-4 4 2v15h-4l-22-8H70l3 10-6 2-5-11H52l-3 13-8-2 3-12H28l-4-2H2zM32 16h11m6 0h23m-18 4q2 7 9 2m21-6 18-3v10zM33 19l-7 12m8-12 4 11" +
      scope,
  ],
  m249: [
    104,
    "M2 15h17l3-6h3v3h9l4-4h35l3 5 21-3 5 2v16h-4l-20-9h-7l5 11-7 2-7-12h-8v14H33V19h-9v-2H2zM34 22h19m-15 4h11m-9-14h26m-10 8q2 6 8 2M29 19l-9 11m10-11 3 9M46 8l3-4h15v4",
  ],
  m3: [
    108,
    "M2 12h45l2-2h20l6 4 24-1 6 1v12l-6 1-25-8h-4l4 10-6 2-6-12H49l-3-2h-6l-2 3H15l-2-3H6v-2H2zM15 15h25m-20 1v3m5-3v3m5-3v3m19-5h16M53 19q2 7 10 2",
  ],
  xm1014: [
    104,
    "M2 12h12l2-4h2v4h23l4-2h25l5 4h11l3-2h12v15h-4L84 19H68l5 11-7 2-6-12H42l-4 2H21l-4-4H5v-3H2zM18 15h22l-2 4H21zm28-1h17M51 20q2 7 10 2m23-8v5",
  ],
  mp5navy: [
    80,
    "M2 12h7l2-5h3l2 3h14l2-2h23l4 4h13l2-2h3v17h-3l-2-10H53l5 12-7 2-7-12H34q-1 10-8 16l-6-3q6-7 7-14H16l-4-3H2zM15 12h39M30 13v5m6 1q2 7 9 2m-5-2 1 3M60 12v5",
  ],
  ump45: [
    81,
    "M2 13h9V8h3v2h41l4 3 16-3 3 2v15h-3l-16-8h-8l5 11-7 2-6-13H33l-4 16-7-2 4-15H13l-2-2H2zM15 14h12m5 0h19m-16 5q3 7 9 2m17-6 13-2v9z",
  ],
  mac10: [
    62,
    "M2 11h7V8h6V6h3v2h19l3 3h16l3 2v14h-3l-2-11H40v5h-6l1 14h-8l-1-14H15l-5-5H2zM10 13h29m-23 8q3 7 10 2m-5-2v3M27 30h7",
  ],
  tmp: [
    70,
    "M2 11h22l4-3h30l6 3v5l-5 3 5 13-9 1-6-14H37l-3 11-6-1 2-11h-6v-2H2zM24 11v5m5-3h30M39 19q3 7 11 2m-6-2 1 3m9 6h8",
  ],
  p90: [
    74,
    "M2 14h9l2-4h13l3-5h11l2 5h24l5 4v13H59l-12-5-6 6h-7l-6-5H16l-5-5H2zM15 14h46m-44 3q0 6 9 3l-2-3zm16 1q2 9 8 5l3-5zm25-2v9",
  ],
  glock18: [
    49,
    "M3 7h3V5h3v2h29V5h3v2h3v7l-5 3 7 15H32l-5-12H17l-3-5H3zM4 12h39M14 15h16l-3 5m-6-5 2 3M35 9v2m3-2v2m-6 18h12",
  ],
  usp: [
    55,
    "M2 10h6V7h4V5h3v2h29l2-2h2v9l-5 3 9 15H37l-6-12H20l-3-5H8v-2H2zM9 12h38m-29 3h15l-2 5m-7-5 2 3M39 9l-1 2m4-2-1 2m-5 18h14",
  ],
  p228: [48, "M3 8h4V6h3v2h28l3-2 3 5-2 4-4 1 7 16H31l-5-12H14l-2-5H3zM4 13h37M13 15h16l-3 5m-7-5 2 3m10-8h6M30 29h13"],
  fiveseven: [
    54,
    "M3 8h5V6h3v2h33l3 5-5 4 9 15H36l-7-12H18l-3-4H5l-2-3zM4 13h42m-30 3h15l-2 4m-6-4 2 2M34 10h7M35 29h14",
  ],
  deagle: [
    60,
    "M3 8h6V5h3v3h8l4-3h24l3 4-3 5-6 2 12 15-2 2H35l-7-12H16l-3-5H3zM4 12h44M14 16h18l-4 5m-7-5 2 3M26 8h11m5-1-2 4m5-4-2 4m-9 19h18",
  ],
  elite: [
    71,
    "M3 13h38l2 5-6 3 8 14H31l-6-10H14l-3-5H3zM4 17h37m-30 3h16l-2 5m-7-5 2 3m10 9h12M19 10V5h40l3 5-5 3 10 14H53l-6-10h-2M20 9h38m-6 15h12",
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
  const [width, path] = outlines[icon];
  return (
    <svg {...line} viewBox={`0 0 ${width} 38`}>
      <path d={path} />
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
