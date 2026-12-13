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

export const SkullIcon = () => (
  <svg {...svg}>
    <path d="M12 3a8 8 0 0 0-8 8c0 2.6 1.3 4.4 3 5.5V20h10v-3.5c1.7-1.1 3-2.9 3-5.5a8 8 0 0 0-8-8z" fill="currentColor" />
    <circle cx="9" cy="11.5" r="2" fill="#1e2119" />
    <circle cx="15" cy="11.5" r="2" fill="#1e2119" />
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

/** Outpost's admins: the command bar and the way into it. */
export const ShieldIcon = () => (
  <svg {...svg}>
    <path d="M12 2.5 20 5.6v6c0 4.9-3.4 8.9-8 9.9-4.6-1-8-5-8-9.9v-6z" fill="currentColor" />
    <path d="m8.4 12 2.5 2.5 4.8-5" fill="none" stroke="#14160f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
