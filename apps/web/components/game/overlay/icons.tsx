// Icons for the in-game screens. The bomb is a bundle of dynamite with a clock face and a fuse: the first drawing (a
// brick with a keypad) read as a radio, the second (sticks with a timer on top) as a tank.
const svg = { viewBox: "0 0 24 24", "aria-hidden": true, focusable: false } as const;

export const BombIcon = () => (
  <svg {...svg}>
    <rect x="3" y="5" width="5.5" height="17" rx="2.75" fill="currentColor" />
    <rect x="9.25" y="4" width="5.5" height="18" rx="2.75" fill="currentColor" />
    <rect x="15.5" y="5" width="5.5" height="17" rx="2.75" fill="currentColor" />
    <rect x="2.5" y="8" width="19" height="1.6" fill="#1e2119" />
    <rect x="2.5" y="18" width="19" height="1.6" fill="#1e2119" />
    <circle cx="12" cy="13.5" r="4.4" fill="#1e2119" />
    <circle cx="12" cy="13.5" r="3.2" fill="currentColor" />
    <path d="M12 11.4v2.3l1.6 1" stroke="#1e2119" strokeWidth="1.1" fill="none" strokeLinecap="round" />
    <path d="M12 4C12 2 14 1.5 15.5 2.5" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" />
  </svg>
);

export const CartIcon = () => (
  <svg {...svg}>
    <path d="M2 4h3l3 11h11l3-8H7" stroke="currentColor" strokeWidth="2" fill="none" />
    <circle cx="9" cy="19" r="1.8" fill="currentColor" />
    <circle cx="18" cy="19" r="1.8" fill="currentColor" />
  </svg>
);

export const DefuserIcon = () => (
  <svg {...svg}>
    <path d="M4 20 14 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    <path d="M13 5h6v6l-3 3-6-6z" fill="currentColor" />
  </svg>
);

export const RobotIcon = () => (
  <svg {...svg} fill="currentColor">
    <path d="M11 3h2v5h-2zM0 11h2v6H0zm22 0h2v6h-2z" />
    <circle cx="12" cy="3" r="2" />
    <rect x="3" y="7" width="18" height="14" rx="3" />
    <path fill="#171c17" d="M7 11h3v4H7zm7 0h3v4h-3zm-5 6h6v1H9z" />
  </svg>
);

export const AdminShieldIcon = () => (
  <svg {...svg}>
    <path
      fill="currentColor"
      fillRule="evenodd"
      d="M12 1 22 5v6q0 7-10 12Q2 18 2 11V5zM12 5 10 9 5.8 9.5 9 12.5 8.3 17 12 15 15.7 17 15 12.5 18.2 9.5 14 9z"
    />
  </svg>
);

export const HiddenFlagIcon = () => (
  <svg {...svg} viewBox="0 0 20 14">
    <path d="M3 13V1m1 1h13l-2 3 2 3H4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M5 3h10l-1 2H5zm0 3h11l1 2H5z" fill="currentColor" opacity=".38" />
  </svg>
);

export const SkullIcon = () => (
  <svg {...svg}>
    <path
      d="M12 3a8 8 0 0 0-8 8c0 2.6 1.3 4.4 3 5.5V20h10v-3.5c1.7-1.1 3-2.9 3-5.5a8 8 0 0 0-8-8z"
      fill="currentColor"
    />
    <circle cx="9" cy="11.5" r="2" fill="#1e2119" />
    <circle cx="15" cy="11.5" r="2" fill="#1e2119" />
  </svg>
);

/** The too-late sticker's skull, its eyes, nose and teeth cut through to the sticker. */
export const StickerSkullIcon = () => (
  <svg {...svg}>
    <path
      fillRule="evenodd"
      fill="currentColor"
      d="M12 2C6.9 2 3 5.6 3 10.4c0 2.8 1.3 4.8 3.2 6v3.1c0 .9.7 1.5 1.5 1.5h.8v-2h1.6v2h3.8v-2h1.6v2h.8c.8 0 1.5-.6 1.5-1.5v-3.1c1.9-1.2 3.2-3.2 3.2-6C21 5.6 17.1 2 12 2zM6.3 11a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0zM13.1 11a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0zM12 13.4l1.4 2.6h-2.8z"
    />
  </svg>
);

/** The vote kick: a player with a cross beside them. */
export const KickIcon = () => (
  <svg {...svg}>
    <circle cx="9" cy="7.5" r="3.6" fill="currentColor" />
    <path d="M2 20.5c0-4 3.1-6.8 7-6.8s7 2.8 7 6.8z" fill="currentColor" />
    <path d="m17 8.5 5 5m0-5-5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

/** Frag16 Server's admins: the command bar and the way into it. */
export const ShieldIcon = () => (
  <svg {...svg}>
    <path d="M12 2.5 20 5.6v6c0 4.9-3.4 8.9-8 9.9-4.6-1-8-5-8-9.9v-6z" fill="currentColor" />
    <path
      d="m8.4 12 2.5 2.5 4.8-5"
      fill="none"
      stroke="#14160f"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** A headshot in the kill feed: a head in profile, its wound and the spatter in blood red (design/hud-feed-notices.html). */
export const BloodyHeadIcon = () => (
  <svg {...svg}>
    <path
      fill="currentColor"
      d="M11.5 3C8 3 5.5 5.6 5.5 9c0 2 .8 3.6 2 4.7V19h6.5v-2.2h2.2c.9 0 1.6-.7 1.6-1.6v-2l1.4-.5c.4-.1.5-.6.3-.9l-1.7-2.6C17.6 5.3 15 3 11.5 3z"
    />
    <circle cx="12.6" cy="8.4" r="1.9" fill="#e0242f" />
    <circle cx="12.6" cy="8.4" r="0.8" fill="#3a0507" />
    <path d="M12.9 10.3c.3 1 .3 2 .1 3" stroke="#e0242f" strokeWidth="1.3" strokeLinecap="round" fill="none" />
    <circle cx="4" cy="6.4" r="1" fill="#e0242f" />
    <circle cx="2.6" cy="9.4" r="0.7" fill="#e0242f" />
    <circle cx="3.6" cy="3.8" r="0.6" fill="#e0242f" />
    <path d="M5.6 5.2 3 4.6M5.2 8.2 2.4 8" stroke="#e0242f" strokeWidth="1.1" strokeLinecap="round" />
  </svg>
);

// The game's centre notices (design/hud-feed-notices.html, option B), drawn in strokes.
const line = {
  ...svg,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** Not enough money: a coin, struck out. */
export const BrokeIcon = () => (
  <svg {...line}>
    <circle cx="12" cy="12" r="8" />
    <path d="M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.6.8-2.6 2s1.1 1.6 2.6 2 2.6.8 2.6 2-1.1 2-2.6 2c-1.2 0-2.1-.4-2.6-1.3M12 6.5V8M12 16v1.5" />
    <path d="M4 20 20 4" />
  </svg>
);

/** Buy time is over. */
export const ClockIcon = () => (
  <svg {...line}>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

/** Something the game won't let us buy or do. */
export const BanIcon = () => (
  <svg {...line}>
    <circle cx="12" cy="12" r="8" />
    <path d="m6.4 6.4 11.2 11.2" />
  </svg>
);

/** Where the bomb goes: a bomb site. */
export const PinIcon = () => (
  <svg {...line}>
    <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z" />
    <circle cx="12" cy="11" r="2" />
  </svg>
);

/** GunGame's leader, in the strip. */
export const StarIcon = () => (
  <svg {...svg}>
    <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" fill="currentColor" />
  </svg>
);

/** CSDM's protection after a spawn: a shield's outline, apart from the admins' filled one. */
export const GuardIcon = () => (
  <svg {...svg}>
    <path
      d="M12 3 19 6v5.6c0 4.2-2.9 7.6-7 8.9-4.1-1.3-7-4.7-7-8.9V6z"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
  </svg>
);
