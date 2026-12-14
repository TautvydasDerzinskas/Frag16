// A blood splatter behind an announcement (lib/game/match/blood.ts): a deep red blob roughened at its edges, flecks
// round it, drips running down. The drips draw themselves in with motion and stand complete without it.
import { useId } from "react";
import { splat, type SplatSpec } from "@/lib/game/match/blood";
import { hudLength } from "@/lib/game/hudSize";
import css from "./Overlay.module.scss";

/** `shown` draws the box that many pixels wide instead of its own size. */
export function BloodSplat({ spec, className, shown }: { spec: SplatSpec; className?: string; shown?: number }) {
  const id = `blood${useId().replace(/[^\w-]/g, "")}`;
  const s = splat(spec);
  const width = shown ?? s.width;
  const height = (width * s.height) / s.width;
  return (
    // Sized inline, in the HUD's designed pixels: the theme's own svg rule would beat the width and height attributes.
    <svg
      className={className}
      width={width}
      height={height}
      style={{ inlineSize: hudLength(width), blockSize: hudLength(height) }}
      viewBox={`0 0 ${s.width} ${s.height}`}
      aria-hidden
      focusable={false}
    >
      <defs>
        <radialGradient id={`${id}-red`} cx="50%" cy="45%" r="60%">
          <stop offset="0" stopColor="#b8151b" />
          <stop offset="0.7" stopColor="#8a0a0e" />
          <stop offset="1" stopColor="#5c0407" />
        </radialGradient>
        <filter id={`${id}-rough`} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves={2} seed={spec.seed % 97} />
          <feDisplacementMap in="SourceGraphic" scale={Math.round(spec.size * 0.22)} />
        </filter>
      </defs>
      <g fill={`url(#${id}-red)`} filter={`url(#${id}-rough)`} opacity={0.92}>
        <path d={s.blob} />
        {s.flecks.map((f, i) => (
          <ellipse key={i} cx={f.x} cy={f.y} rx={f.rx} ry={f.ry} transform={`rotate(${f.angle} ${f.x} ${f.y})`} />
        ))}
        {s.drips.map((d, i) => (
          <g key={i} className={css.drip}>
            <line
              x1={d.x}
              y1={d.y}
              x2={d.x}
              y2={d.y + d.length}
              pathLength={1}
              stroke="#7a080c"
              strokeWidth={d.width}
              strokeLinecap="round"
            />
            <circle cx={d.x} cy={d.y + d.length} r={d.width * 0.8} fill="#7a080c" />
          </g>
        ))}
      </g>
    </svg>
  );
}
