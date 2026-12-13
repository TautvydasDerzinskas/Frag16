// Zombie Plague's pictures, drawn for this project (design/zombie-hud.html, design/zombie-menus.html): a hand rising
// from the ground, a person, a virus, the nemesis's horned head and the survivor's starred shield.
import type { BannerIcon } from "@/lib/game/match/zombie";

const svg = { viewBox: "0 0 24 24", "aria-hidden": true, focusable: false } as const;
/** The dark the virus's spots are cut in, as the HUD's other icons use. */
const DARK = "#141710";

export const ZombieIcon = () => (
  <svg {...svg}>
    <path
      d="M7.2 21v-5.2L4.6 12.2c-.6-.9.5-1.9 1.4-1.2l2.1 1.7V5.6l-.5-1.4c-.2-.7.8-1 1.1-.4l.9 1.6V10h.7V3.6l-.4-1.3c-.2-.7.8-1 1.1-.3l.8 1.6V10h.7V4.6l-.3-1.3c-.1-.7.9-.9 1.1-.2l.7 1.7V10.5h.7V6.6l-.2-1.2c-.1-.7.9-.8 1.1-.1l.6 1.6v8c0 2.4-1.2 4.3-2.8 5.2V21z"
      fill="currentColor"
    />
    <path d="M2.5 21.5h19" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const HumanIcon = () => (
  <svg {...svg}>
    <circle cx="12" cy="7" r="4.2" fill="currentColor" />
    <path d="M3.8 21.5c0-4.6 3.7-8 8.2-8s8.2 3.4 8.2 8z" fill="currentColor" />
  </svg>
);

/** Eight spikes with a knob each around a round body. */
const SPIKES = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  const at = (r: number) => [12 + Math.cos(a) * r, 12 + Math.sin(a) * r].map((v) => Number(v.toFixed(2)));
  const [x1, y1] = at(5);
  const [x2, y2] = at(8.3);
  const [cx, cy] = at(9.2);
  return { line: `M${x1} ${y1}L${x2} ${y2}`, cx: cx!, cy: cy! };
});

export const VirusIcon = () => (
  <svg {...svg}>
    <circle cx="12" cy="12" r="5.4" fill="currentColor" />
    {SPIKES.map((s) => (
      <g key={s.line}>
        <path d={s.line} stroke="currentColor" strokeWidth="1.6" />
        <circle cx={s.cx} cy={s.cy} r="1.6" fill="currentColor" />
      </g>
    ))}
    <circle cx="10.2" cy="10.6" r="1.3" fill={DARK} />
    <circle cx="13.8" cy="13.2" r="1" fill={DARK} />
  </svg>
);

const SHIELD = "M12 2l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V5z";

export const NemesisIcon = () => (
  <svg {...svg}>
    <path d="M12 4c4.4 0 8 3.3 8 7.6 0 2.4-1.1 4.3-2.8 5.5V20H6.8v-2.9A6.9 6.9 0 0 1 4 11.6C4 7.3 7.6 4 12 4z" fill="currentColor" />
    <path d="M5.2 7.4L2.6 2.8l4.9 2.6zM18.8 7.4l2.6-4.6-4.9 2.6z" fill="currentColor" />
    <path d="M7.6 11.2l3 1.4-3 1.4zM16.4 11.2l-3 1.4 3 1.4z" fill={DARK} />
    <path d="M9.5 20v-2.2M12 20v-2.2M14.5 20v-2.2" stroke={DARK} strokeWidth="1.2" />
  </svg>
);

export const SurvivorIcon = () => (
  <svg {...svg}>
    <path d={SHIELD} fill="currentColor" />
    <path d="M12 7l1.4 3.1 3.4.3-2.6 2.2.8 3.3L12 14.2l-3 1.7.8-3.3-2.6-2.2 3.4-.3z" fill={DARK} />
  </svg>
);

export function ZombiePicture({ icon }: { icon: BannerIcon }) {
  if (icon === "zombie") return <ZombieIcon />;
  if (icon === "human") return <HumanIcon />;
  if (icon === "nemesis") return <NemesisIcon />;
  if (icon === "survivor") return <SurvivorIcon />;
  return <VirusIcon />;
}

