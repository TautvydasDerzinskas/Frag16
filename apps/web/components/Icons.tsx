import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;
const base = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "aria-hidden": true } as const;

/** Frag16's mark: a reticle with 16 at its centre (design/frag16-logo.html, option A). The ring takes the text colour. */
export const LogoIcon = (p: P) => (
  <svg viewBox="0 0 128 128" aria-hidden="true" {...p}>
    <g fill="none" stroke="currentColor" strokeWidth={8}>
      <circle cx="64" cy="64" r="46" />
      <path d="M64 4v24M64 100v24M4 64h24M100 64h24" />
    </g>
    <g fill="currentColor" style={{ color: "var(--bright)" }}>
      <path d="M46 42H57V86H46V54H39V49Z" />
      <path fillRule="evenodd" d="M90 42H70L64 48V80L70 86H84L90 80V64L84 58H73V51H90ZM73 67H81V77H73Z" />
    </g>
  </svg>
);
export const PinIcon = (p: P) => (
  <svg {...base} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" {...p}>
    <path d="M9 3.5h6l-1 5.5 3 3V14H7v-2l3-3z" />
    <path d="M12 14v6.5" />
  </svg>
);
export const FullscreenIcon = (p: P) => (
  <svg {...base} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
  </svg>
);
export const SearchIcon = (p: P) => (
  <svg {...base} strokeWidth={2} strokeLinecap="round" {...p}>
    <circle cx="11" cy="11" r="6" />
    <path d="M20 20l-4.5-4.5" />
  </svg>
);
export const ChevIcon = (p: P) => (
  <svg {...base} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M6 9l6 6 6-6" />
  </svg>
);
export const LockIcon = (p: P) => (
  <svg {...base} strokeWidth={2} strokeLinejoin="round" {...p}>
    <rect x="5" y="11" width="14" height="9" rx="1" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);
export const UserIcon = (p: P) => (
  <svg {...base} strokeWidth={1.8} strokeLinecap="round" {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6" />
  </svg>
);
