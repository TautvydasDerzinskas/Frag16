// Zombie Plague's pictures, drawn for this project (design/zombie-hud.html): a hand rising from the ground, a person
// and a virus.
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

export function ZombiePicture({ icon }: { icon: BannerIcon }) {
  if (icon === "zombie") return <ZombieIcon />;
  if (icon === "human") return <HumanIcon />;
  return <VirusIcon />;
}
