// Icons for the in-game screens. The bomb is three taped charges with a timer and a wire, so it can't be read as a
// radio (the first drawing's fault).
const svg = { viewBox: "0 0 24 24", "aria-hidden": true, focusable: false } as const;

export const BombIcon = () => (
  <svg {...svg}>
    <rect x="3" y="10" width="5" height="11" rx="2.5" fill="currentColor" />
    <rect x="9.5" y="10" width="5" height="11" rx="2.5" fill="currentColor" />
    <rect x="16" y="10" width="5" height="11" rx="2.5" fill="currentColor" />
    <rect x="2" y="13.5" width="20" height="3" fill="#1e2119" />
    <rect x="7" y="4" width="10" height="5" rx="1" fill="currentColor" />
    <rect x="8.5" y="5.4" width="7" height="2.2" fill="#1e2119" />
    <path d="M17 6.5c3 0 4 1.5 4 3.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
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
