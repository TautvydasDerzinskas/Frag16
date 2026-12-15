"use client";

// War3FT's race menu as a film strip (design/war3-shop-races.html, option 3C): a tall slice of each race's portrait,
// the one under the pointer or the arrow keys open wide with its skills and ultimate. A number picks at once, as in
// War3FT's menu; Enter picks the open race. The four original races come first, then a gap, then the heroes.
import type { CSSProperties } from "react";
import { keyAllowed, keyLabel } from "@/lib/game/match/menu";
import { RACES } from "@/lib/game/match/war3";
import { PORTRAITS, portraitSrc, slicePosition } from "@/lib/game/match/war3Art";
import { isHero, RACE_SKILLS, type RaceMenu } from "@/lib/game/match/war3Races";
import { BoltIcon, MouseIcon, RaceEmblem } from "./war3Icons";
import overlay from "./Overlay.module.scss";
import css from "./War3.module.scss";

const xpText = (xp: number | null) =>
  xp === null ? null : xp > 0 ? `${xp.toLocaleString("en-US")} XP saved` : "New race";

export function RacePicker({
  menu,
  keys,
  focus,
  portraits,
  onFocus,
  pick,
}: {
  menu: RaceMenu;
  /** The keys War3FT's menu takes. */
  keys: number;
  /** Which race (its place in the menu) the strip has open. */
  focus: number;
  /** The page's pictures folder, where the portraits are. */
  portraits: string | undefined;
  onFocus: (index: number) => void;
  pick: (key: number) => void;
}) {
  return (
    <>
      {/* The HUD dims behind the strip: choosing a race has the screen to itself. */}
      <div className={css.pickerShade} aria-hidden="true" />
      <section className={css.picker} aria-label="Choose your race">
        <b className={css.pickerTitle}>Choose your race</b>
        <div className={css.film}>
          {menu.races.map((choice, i) => {
            const race = RACES[choice.race]!;
            const skills = RACE_SKILLS[choice.race];
            const open = i === focus;
            const src = portraitSrc(choice.race, portraits);
            const before = menu.races[i - 1];
            const classes = [
              css.slice,
              overlay[`race${choice.race}`],
              open ? css.sliceOpen : "",
              choice.current ? css.sliceCurrent : "",
              choice.next ? css.sliceNext : "",
              before && !isHero(before.race) && isHero(choice.race) ? css.heroes : "",
            ];
            const xp = xpText(choice.xp);
            return (
              <button
                key={choice.key}
                type="button"
                className={classes.join(" ")}
                disabled={!keyAllowed(keys, choice.key)}
                aria-label={`${keyLabel(choice.key)}: ${race.name}${choice.current ? ", your race" : ""}${choice.next ? ", next round" : ""}`}
                aria-current={open}
                onMouseEnter={() => onFocus(i)}
                onFocus={() => onFocus(i)}
                onClick={() => pick(choice.key)}
              >
                {src ? (
                  <img
                    className={css.slicePic}
                    src={src}
                    alt=""
                    draggable={false}
                    style={
                      {
                        objectPosition: slicePosition(choice.race),
                        "--face-lift": PORTRAITS[choice.race]?.lift ?? 1,
                      } as CSSProperties
                    }
                  />
                ) : (
                  <span className={css.sliceEmblem}>
                    <RaceEmblem race={choice.race} />
                  </span>
                )}
                {choice.current && <span className={css.sliceTag}>Your race</span>}
                {choice.next && <span className={`${css.sliceTag} ${css.sliceTagNext}`}>Next round</span>}
                {open ? (
                  <span className={css.about}>
                    <span className={css.aboutName}>
                      <kbd>{keyLabel(choice.key)}</kbd>
                      {race.name}
                    </span>
                    {skills && (
                      <span className={css.skills}>
                        {skills.skills.map((skill) => (
                          <span key={skill}>{skill}</span>
                        ))}
                        {skills.passive && <span className={css.passive}>{skills.passive} (passive)</span>}
                        <span className={css.ultimateSkill}>
                          <BoltIcon />
                          {skills.ultimate}
                          <kbd>
                            <MouseIcon />
                          </kbd>
                        </span>
                      </span>
                    )}
                    {xp && <span className={css.aboutXp}>{xp}</span>}
                  </span>
                ) : (
                  <span className={css.sliceLabel}>
                    <span>{race.short}</span>
                    <kbd>{keyLabel(choice.key)}</kbd>
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className={css.pickerFoot}>
          <kbd>←</kbd>
          <kbd>→</kbd> look · Enter or a number picks
          {menu.auto !== null && (
            <>
              {" · "}
              <button
                type="button"
                className={css.footButton}
                disabled={!keyAllowed(keys, menu.auto)}
                onClick={() => pick(menu.auto!)}
              >
                <kbd>{keyLabel(menu.auto)}</kbd> Auto-select
              </button>
            </>
          )}
          {" · "}
          {menu.cancel !== null ? (
            <button type="button" className={css.footButton} onClick={() => pick(menu.cancel!)}>
              <kbd>{keyLabel(menu.cancel)}</kbd> Cancel
            </button>
          ) : (
            "Esc closes"
          )}
        </p>
      </section>
    </>
  );
}
