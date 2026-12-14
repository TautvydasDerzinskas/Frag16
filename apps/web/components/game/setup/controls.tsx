// Small controls of the play setup window: a setting's row, a row of buttons with one chosen (a radio group: arrow
// keys move the choice), an on/off switch, and a slider.
import type { KeyboardEvent, ReactNode } from "react";
import css from "./PlaySetup.module.scss";

/** Moves a radio group's choice with the arrow keys, Home and End, as a radio group does, and focuses it. */
export function radioKeys<T>(values: readonly T[], value: T, choose: (next: T) => void) {
  return (e: KeyboardEvent<HTMLElement>) => {
    const at = values.indexOf(value);
    const to = {
      ArrowRight: at + 1,
      ArrowDown: at + 1,
      ArrowLeft: at - 1,
      ArrowUp: at - 1,
      Home: 0,
      End: values.length - 1,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + values.length) % values.length;
    choose(values[next]!);
    // `values` are the group's enabled choices, in the order they show.
    const buttons = e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)');
    buttons[next]?.focus();
  };
}

type PickProps<T extends string | number> = {
  label: string;
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
};

export function Pick<T extends string | number>({ label, options, value, onChange }: PickProps<T>) {
  return (
    <div
      className={css.pick}
      role="radiogroup"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={radioKeys(
        options.map((o) => o.value),
        value,
        onChange,
      )}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      className={css.switch}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    >
      <i />
    </button>
  );
}

/** A setting: its name, a hint under it, what it costs (the graphics card or the processor), and its control. */
export function Setting({
  label,
  hint,
  cost,
  changed = false,
  children,
  after,
}: {
  label: string;
  hint?: string;
  cost?: "GPU" | "CPU";
  /** A preset just changed it: the row lights for a moment. */
  changed?: boolean;
  children: ReactNode;
  after?: ReactNode;
}) {
  return (
    <div className={changed ? `${css.setting} ${css.changed}` : css.setting}>
      <div className={css.label}>
        <b>
          {label}
          {cost && (
            <span className={css.cost} title={cost === "GPU" ? "Costs the graphics card" : "Costs the processor"}>
              {cost}
            </span>
          )}
        </b>
        {hint && <small>{hint}</small>}
      </div>
      {children}
      {after}
    </div>
  );
}

type SliderProps = {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  /** The value as the row shows it, and as a screen reader reads it. */
  show: (value: number) => string;
};

/** A native range input (arrow keys, Page Up and Down, Home and End), with its value beside it. */
export function Slider({ label, min, max, step, value, onChange, show }: SliderProps) {
  return (
    <span className={css.slider}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={show(value)}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output aria-hidden="true">{show(value)}</output>
    </span>
  );
}
