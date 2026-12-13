// Small controls of the play setup window: a row of buttons with one chosen (a radio group: arrow keys move the
// choice), and an on/off switch.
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
