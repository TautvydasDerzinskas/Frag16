// War3FT race emblems and item icons, drawn for this project (design/war3-hud.html). Each is one colour
// (currentColor) with dark cut-outs, so the HUD tints it.
import type { ReactNode } from "react";

const CUT = "#141710";
const svg = { viewBox: "0 0 24 24", "aria-hidden": true, focusable: false } as const;
const line = { stroke: "currentColor", fill: "none", strokeLinecap: "round" } as const;

/** By race id (0 = no race yet). */
const EMBLEMS: Record<number, ReactNode> = {
  0: (
    <>
      <circle cx="12" cy="12" r="9" fill="currentColor" />
      <path
        d="M9.4 9.4a2.7 2.7 0 1 1 3.8 2.5c-.8.4-1.2 1-1.2 1.8v.6"
        stroke={CUT}
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="12" cy="17.2" r="1.2" fill={CUT} />
    </>
  ),
  1: (
    <>
      <path
        d="M12 2.5c-4.7 0-8 3.2-8 7.6 0 2.6 1.2 4.4 3 5.4V19c0 .8.7 1.5 1.5 1.5h7c.8 0 1.5-.7 1.5-1.5v-3.5c1.8-1 3-2.8 3-5.4 0-4.4-3.3-7.6-8-7.6z"
        fill="currentColor"
      />
      <circle cx="8.8" cy="11" r="2" fill={CUT} />
      <circle cx="15.2" cy="11" r="2" fill={CUT} />
      <path d="M12 13.4l-1.1 2.1h2.2z" fill={CUT} />
      <path d="M10 17.6v2.6M12 17.6v2.6M14 17.6v2.6" stroke={CUT} strokeWidth="1" />
    </>
  ),
  2: (
    <>
      <path d="M12 2l8 3v6c0 5-3.4 9-8 11-4.6-2-8-6-8-11V5z" fill="currentColor" />
      <path d="M12 6v12M7.5 10.5h9" stroke={CUT} strokeWidth="2.2" />
    </>
  ),
  3: (
    <>
      <path d="M6 5l13 15M18 5L5 20" {...line} strokeWidth="2.2" />
      <path
        d="M2.5 7.5C2.5 4 5.5 2 8.6 2.6L9 3.5 5.2 8.8zM21.5 7.5C21.5 4 18.5 2 15.4 2.6L15 3.5l3.8 5.3z"
        fill="currentColor"
      />
    </>
  ),
  4: (
    <>
      <path d="M14.5 2.5a9.5 9.5 0 1 0 7 16A8 8 0 0 1 14.5 2.5z" fill="currentColor" />
      <path d="M18 5.5l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z" fill="currentColor" />
    </>
  ),
  5: (
    <>
      <path
        d="M12 1.8c1 3.6 5.2 5.6 5.2 10.6A5.2 5.2 0 0 1 12 17.8a5.2 5.2 0 0 1-5.2-5.6c0-2.1 1-3.6 2.1-4.6 0 2.1 1 3.1 2.1 3.1-1-3.1 0-6.2 1-8.9z"
        fill="currentColor"
      />
      <path d="M6 21h12" {...line} strokeWidth="2.2" />
    </>
  ),
  6: (
    <>
      <path d="M12 2c-4 0-7 1.5-7 1.5V11c0 5 3 9 7 11 4-2 7-6 7-11V3.5S16 2 12 2z" fill="currentColor" />
      <path d="M7.4 9.3l3.3 1.4-3.3 1.4zM16.6 9.3l-3.3 1.4 3.3 1.4z" fill={CUT} />
      <path d="M9 15.5h6l-3 3.5z" fill={CUT} />
      <path d="M12 4v3.5" stroke={CUT} strokeWidth="1.3" />
    </>
  ),
  7: (
    <>
      <path d="M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z" fill="currentColor" />
      <path
        d="M12 2c3 2 3.5 5 2 7.6C12.6 7 10.2 5.5 12 2zM20.7 17c-3.2 1.6-6.1.7-7.6-1.9 2.9.2 5.4-1 7.6 1.9zM3.3 17c.2-3.6 2.6-5.5 5.6-5.6-1.4 2.6-1.2 5.3-5.6 5.6z"
        fill="currentColor"
      />
    </>
  ),
  8: (
    <>
      <ellipse cx="12" cy="14" rx="5.5" ry="7" fill="currentColor" />
      <path d="M12 7.5v13.5" stroke={CUT} strokeWidth="1.3" />
      <circle cx="12" cy="5.6" r="2.6" fill="currentColor" />
      <path
        d="M6.5 11L3 9M6.5 15H2.8M6.6 18.5L3.6 21M17.5 11L21 9M17.5 15h3.7M17.4 18.5l3 2.5M10.6 3.6L9 1.6M13.4 3.6L15 1.6"
        {...line}
        strokeWidth="1.5"
      />
    </>
  ),
  9: (
    <>
      <path d="M12 4a8 8 0 1 0 8 8c0-2.6-2-4.2-4-4.2s-3.6 1.6-3.6 3.6 1.6 3.4 3.1 3.4" {...line} strokeWidth="2.4" />
      <circle cx="8.6" cy="9" r="1.7" fill="currentColor" />
    </>
  ),
};

/** By item key (lib/game/match/war3 ITEMS). */
const ITEM_ICONS: Record<string, ReactNode> = {
  ankh: (
    <>
      <ellipse cx="12" cy="6.5" rx="3.2" ry="4.1" {...line} strokeWidth="2.3" />
      <path d="M12 10.6V22M6 13.2h12" {...line} strokeWidth="2.5" />
    </>
  ),
  boots: <path d="M7 2.5h5.5v9.2l6.3 3.6c1.3.8 1.7 2.3 1.2 3.9H4.5V3zM4.5 19.2v2.3H20v-2.3z" fill="currentColor" />,
  claw: (
    <path
      d="M5.5 21C7.8 15 9 9.8 8.6 3.5M11.2 21c2.3-6 3.4-11.2 3-17.5M16.8 21c2.2-5.2 3-9.6 2.6-14.5"
      {...line}
      strokeWidth="2.3"
    />
  ),
  cloak: (
    <>
      <path d="M12 2c-3 0-5 2.5-5 5.5L3 21h18L17 7.5C17 4.5 15 2 12 2z" fill="currentColor" />
      <path d="M9.5 8.5a2.5 2.5 0 0 0 5 0" stroke={CUT} strokeWidth="1.4" fill="none" />
    </>
  ),
  mask: (
    <>
      <path d="M4 5c3-1.5 13-1.5 16 0 0 8-3 14-8 15C7 19 4 13 4 5z" fill="currentColor" />
      <path d="M7 9.5l3.5 1L7 12zM17 9.5l-3.5 1L17 12z" fill={CUT} />
    </>
  ),
  necklace: (
    <>
      <path d="M5 3c0 6 3 9 7 10 4-1 7-4 7-10" {...line} strokeWidth="1.8" />
      <path d="M12 13l3.2 4-3.2 4.5L8.8 17z" fill="currentColor" />
    </>
  ),
  orb: (
    <>
      <circle cx="12" cy="12" r="8.5" fill="currentColor" />
      <path d="M12 6v12M6.8 9l10.4 6M17.2 9L6.8 15" stroke={CUT} strokeWidth="1.3" />
    </>
  ),
  periapt: (
    <path d="M12 21C5 16 3 12.5 3 9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 9 2.5c0 3-2 6.5-9 11.5z" fill="currentColor" />
  ),
  tome: (
    <>
      <path d="M5 3.5h11a3 3 0 0 1 3 3v14H8a3 3 0 0 1-3-3z" fill="currentColor" />
      <path d="M8 20.5a3 3 0 0 1 0-6h11" stroke={CUT} strokeWidth="1.4" fill="none" />
    </>
  ),
  scroll: (
    <>
      <path d="M7 3h11a2 2 0 0 1 2 2v14h-2V6H7z" fill="currentColor" />
      <path d="M4 7h12v12a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2z" fill="currentColor" />
      <path d="M7 11h6M7 14h6M7 17h4" stroke={CUT} strokeWidth="1.3" />
    </>
  ),
  protectant: (
    <>
      <path d="M12 2l7 3v6c0 5-3 9-7 11-4-2-7-6-7-11V5z" fill="currentColor" />
      <circle cx="12" cy="11.5" r="3" fill={CUT} />
    </>
  ),
  helm: (
    <>
      <path d="M4 15a8 8 0 0 1 16 0v3h-4v-3H8v3H4z" fill="currentColor" />
      <path d="M12 7v6" stroke={CUT} strokeWidth="1.6" />
    </>
  ),
  amulet: (
    <>
      <path d="M5 4l3.5 4h7L19 4v9a7 7 0 0 1-14 0z" fill="currentColor" />
      <circle cx="9.5" cy="12" r="1.3" fill={CUT} />
      <circle cx="14.5" cy="12" r="1.3" fill={CUT} />
      <path d="M11 15.5h2l-1 1.2z" fill={CUT} />
    </>
  ),
  sock: (
    <>
      <path d="M8 2h7v10l-3 6.5a3.5 3.5 0 0 1-6.3-3L8 11z" fill="currentColor" />
      <path d="M8 5h7" stroke={CUT} strokeWidth="1.4" />
    </>
  ),
  gloves: (
    <path
      d="M7 21v-8L5 8.5a1.3 1.3 0 0 1 2.3-1.1L9 10V4a1.3 1.3 0 0 1 2.6 0v5V3a1.3 1.3 0 0 1 2.6 0v6V4.5a1.3 1.3 0 0 1 2.6 0V15c0 3.5-2 6-5 6z"
      fill="currentColor"
    />
  ),
  ring: (
    <>
      <circle cx="12" cy="14.5" r="6" {...line} strokeWidth="2.4" />
      <path d="M12 3l3 3.5-3 2.8-3-2.8z" fill="currentColor" />
    </>
  ),
  chameleon: (
    <>
      <path d="M12 4a8 8 0 1 0 8 8c0-2.6-2-4.2-4-4.2s-3.6 1.6-3.6 3.6 1.6 3.4 3.1 3.4" {...line} strokeWidth="2.4" />
      <circle cx="8.6" cy="9" r="1.7" fill="currentColor" />
    </>
  ),
  mole: (
    <>
      <path d="M2 20c2-6 6-9 10-9s8 3 10 9z" fill="currentColor" />
      <circle cx="12" cy="7" r="3.5" fill="currentColor" />
    </>
  ),
};

const GEM = <path d="M12 3l7 6-7 12L5 9z" fill="currentColor" />;

export const RaceEmblem = ({ race }: { race: number }) => <svg {...svg}>{EMBLEMS[race] ?? EMBLEMS[0]}</svg>;
export const ItemIcon = ({ item }: { item: string }) => <svg {...svg}>{ITEM_ICONS[item] ?? GEM}</svg>;
export const BoltIcon = () => (
  <svg {...svg}>
    <path d="M13 2L4 14h6l-1 8 9-12h-6z" fill="currentColor" />
  </svg>
);
/** Middle click: a mouse with its wheel lit. */
export const MouseIcon = () => (
  <svg viewBox="0 0 12 16" aria-hidden focusable={false}>
    <rect x="1" y="1" width="10" height="14" rx="5" {...line} strokeWidth={1.5} />
    <path d="M6 1v5" {...line} strokeWidth={1.2} />
    <rect x="4.7" y="3" width="2.6" height="3.6" rx="1.3" fill="currentColor" />
  </svg>
);
/** An ultimate before War3FT's ultimate level. */
export const LockIcon = () => (
  <svg {...svg}>
    <rect x="5" y="10" width="14" height="10" rx="2" fill="currentColor" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" {...line} strokeWidth={2} />
  </svg>
);
/** Shadow Hunter's Serpent Ward: a totem on its base. */
export const WardIcon = () => (
  <svg {...svg}>
    <path d="M12 2l3 5h-2v9h-2V7H9z" fill="currentColor" />
    <path d="M7 22h10l-2-5H9z" fill="currentColor" />
  </svg>
);
/** Undead's levitation: a feather. */
export const FeatherIcon = () => (
  <svg {...svg}>
    <path d="M20 3C11 3 5 9 5 17l-2 4 2-1c8 0 15-6 15-17z" fill="currentColor" />
    <path d="M6 18L15 9" stroke={CUT} strokeWidth={1.4} strokeLinecap="round" />
  </svg>
);
