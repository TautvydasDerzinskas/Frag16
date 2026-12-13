// Radio call icons, drawn for this project (design/hud-radio-streaks.html): line drawings in currentColor, so the
// card tints them.
import type { ReactNode } from "react";
import type { RadioIcon as Name } from "@/lib/game/match/radio";

const ICONS: Record<Name, ReactNode> = {
  shield: <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />,
  flag: <path d="M5 21V4h12l-2.5 4L17 12H5" />,
  pin: (
    <>
      <path d="M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11z" />
      <circle cx="12" cy="10" r="2" />
    </>
  ),
  regroup: <path d="M4 4l5 5M20 4l-5 5M4 20l5-5M20 20l-5-5M9 5v4H5M15 5v4h4M9 19v-4H5M15 19v-4h4" />,
  follow: <path d="M5 6l6 6-6 6M12 6l6 6-6 6" />,
  fire: <path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.6 0 2 1 3 2 3-1-3 0-6.2.8-8.4z" />,
  go: <path d="M7 5l12 7-12 7z" />,
  back: <path d="M10 7l-5 5 5 5M5 12h9a5 5 0 0 1 0 10h-2" />,
  together: (
    <>
      <circle cx="8" cy="8" r="3" />
      <circle cx="16" cy="8" r="3" />
      <path d="M3 20c0-3 2.2-5 5-5s5 2 5 5M11 20c0-3 2.2-5 5-5s5 2 5 5" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </>
  ),
  storm: <path d="M6 13l6-6 6 6M6 19l6-6 6 6" />,
  radio: (
    <>
      <path d="M4.5 9.5a10 10 0 0 1 15 0M7.5 12.5a6 6 0 0 1 9 0" />
      <circle cx="12" cy="16.5" r="1.6" fill="currentColor" />
    </>
  ),
  yes: <path d="M5 12.5l4.5 4.5L19 7" />,
  eye: (
    <>
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  backup: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M19 8v6M16 11h6" />
    </>
  ),
  clear: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l3 3 5-6" />
    </>
  ),
  bomb: (
    <>
      <circle cx="11" cy="14" r="6.5" />
      <path d="M15.5 9.5l2.5-2.5M18 4.5l.5-1.5M20 6.5l1.5-.5" />
    </>
  ),
  no: <path d="M6 6l12 12M18 6L6 18" />,
  down: (
    <>
      <circle cx="12" cy="10" r="7" />
      <path d="M9 21v-3M12 21v-3M15 21v-3" />
      <circle cx="9.3" cy="10" r="1.4" fill="currentColor" />
      <circle cx="14.7" cy="10" r="1.4" fill="currentColor" />
    </>
  ),
};

export const RadioIcon = ({ name }: { name: Name }) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden
    focusable={false}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {ICONS[name]}
  </svg>
);
