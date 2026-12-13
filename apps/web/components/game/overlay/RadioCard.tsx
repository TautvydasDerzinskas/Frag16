"use client";

// The radio menus as one card (design/hud-radio-streaks.html, option B): tabs for the menus on Z, X and V, the open
// one's calls with their keys and icons, and 0 to close. Keys work as in the game (lib/game/match/keys): Z, X and V go
// on to the game, which opens the other menu in place, and 1–9 send a call. A click does the same when the mouse is free.
import type { RadioMenu, TextMenu } from "@/lib/game/match/menu";
import { RADIO_TABS, radioCalls } from "@/lib/game/match/radio";
import { RadioIcon } from "./radioIcons";
import css from "./Overlay.module.scss";

type Props = {
  radio: RadioMenu;
  menu: TextMenu;
  keys: number;
  pick: (key: number) => void;
  /** Runs a console command: a tab opens its menu with the game's own radio1–radio3. */
  run: (command: string) => void;
};

export function RadioCard({ radio, menu, keys, pick, run }: Props) {
  const calls = radioCalls(radio, menu, keys);
  const tab = RADIO_TABS.find((t) => t.menu === radio);
  return (
    <section className={`${css.glass} ${css.radio}`} aria-label={menu.title || `Radio: ${tab?.label ?? ""}`}>
      <div className={css.radioTabs} role="tablist" aria-label="Radio menus">
        {RADIO_TABS.map((t) => (
          <button
            key={t.menu}
            type="button"
            role="tab"
            aria-selected={t.menu === radio}
            className={`${css.radioTab} ${t.menu === radio ? css.radioTabOn : ""}`}
            onClick={() => t.menu !== radio && run(t.command)}
          >
            <kbd>{t.key}</kbd>
            {t.label}
          </button>
        ))}
      </div>
      <div className={css.radioCalls} role="tabpanel">
        {calls.map((call) => (
          <button
            key={call.key}
            type="button"
            className={`${css.radioCall} ${call.urgent ? css.radioUrgent : ""}`}
            disabled={call.disabled}
            onClick={() => pick(call.key)}
          >
            <kbd>{call.key}</kbd>
            {call.icon ? <RadioIcon name={call.icon} /> : <span />}
            <span>{call.label}</span>
          </button>
        ))}
      </div>
      <div className={css.radioFoot}>
        <button type="button" className={css.radioClose} onClick={() => pick(10)}>
          <kbd>0</kbd>Close
        </button>
        <span>Calls go to your team</span>
      </div>
    </section>
  );
}
