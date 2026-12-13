// The crosshair: a preview over a bit of scene, its colour, size, see-through and spreading.
import { type CSSProperties, useState } from "react";
import { CROSSHAIR_COLOURS, CROSSHAIR_SIZES, type Crosshair, crosshairRgb } from "@/lib/game/setup/crosshair";
import { Pick, Switch, radioKeys } from "./controls";
import css from "./PlaySetup.module.scss";

const LENGTH = { auto: 8, small: 6, medium: 9, large: 13 } as const;
const SIZE_NAMES = { auto: "Auto", small: "Small", medium: "Medium", large: "Large" } as const;

export const crosshairSummary = (c: Crosshair) =>
  `${CROSSHAIR_COLOURS.find((x) => x.id === c.colour)!.name}, ${SIZE_NAMES[c.size].toLowerCase()}`;

/** The crosshair as the game draws it: four lines around a gap, which widens while moving (`spread`). */
export function CrosshairPreview({ crosshair, spread = false }: { crosshair: Crosshair; spread?: boolean }) {
  const len = LENGTH[crosshair.size];
  const gap = spread && crosshair.dynamic ? 9 : 4;
  const [r, g, b] = crosshairRgb(crosshair.colour);
  const t = 2;
  const c = 50;
  return (
    <div className={css.aim} aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <g
          fill={`rgb(${r} ${g} ${b})`}
          opacity={crosshair.translucent ? 0.72 : 1}
          style={crosshair.translucent ? { mixBlendMode: "screen" } : undefined}
        >
          <rect x={c - t / 2} y={c - gap - len} width={t} height={len} />
          <rect x={c - t / 2} y={c + gap} width={t} height={len} />
          <rect x={c - gap - len} y={c - t / 2} width={len} height={t} />
          <rect x={c + gap} y={c - t / 2} width={len} height={t} />
        </g>
      </svg>
    </div>
  );
}

export function CrosshairPicker({ crosshair, onChange }: { crosshair: Crosshair; onChange: (c: Crosshair) => void }) {
  // The preview spreads while the pointer is over it, as the crosshair does while moving.
  const [moving, setMoving] = useState(false);
  const set = (part: Partial<Crosshair>) => onChange({ ...crosshair, ...part });
  const colours = CROSSHAIR_COLOURS.map((c) => c.id);
  return (
    <div className={css.drawer} id="setup-crosshair">
      <div onPointerEnter={() => setMoving(true)} onPointerLeave={() => setMoving(false)}>
        <CrosshairPreview crosshair={crosshair} spread={moving} />
      </div>
      <div className={css.rows}>
        <span id="crosshair-colour">Colour</span>
        <div
          className={css.swatches}
          role="radiogroup"
          tabIndex={-1}
          aria-labelledby="crosshair-colour"
          onKeyDown={radioKeys(colours, crosshair.colour, (colour) => set({ colour }))}
        >
          {CROSSHAIR_COLOURS.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              className={css.swatch}
              style={{ "--swatch": `rgb(${c.rgb.join(" ")})` } as CSSProperties}
              aria-checked={crosshair.colour === c.id}
              tabIndex={crosshair.colour === c.id ? 0 : -1}
              aria-label={c.name}
              title={c.name}
              onClick={() => set({ colour: c.id })}
            />
          ))}
        </div>
        <span>Size</span>
        <Pick
          label="Crosshair size"
          options={CROSSHAIR_SIZES.map((s) => ({ value: s, label: SIZE_NAMES[s] }))}
          value={crosshair.size}
          onChange={(size) => set({ size })}
        />
        <span>See-through</span>
        <Switch
          label="See-through crosshair"
          on={crosshair.translucent}
          onChange={(translucent) => set({ translucent })}
        />
        <span>Spreads</span>
        <Switch
          label="Crosshair spreads as you move and shoot"
          on={crosshair.dynamic}
          onChange={(dynamic) => set({ dynamic })}
        />
      </div>
    </div>
  );
}
