"use client";

// The War3FT panel's race face and action slots (design/war3-shop-races.html, option 1C). The face is the race's
// portrait cropped round to its face, or the drawn emblem without one. Beside our own panel, a small command card:
// the ultimate on middle click (locked before War3FT's ultimate level, lit while War3FT says it's ready) and the race
// key's action on H, for the races that have one. XP gained or lost cuts into the face like the radar's TV (XpCut).
import { type ComponentType, type CSSProperties, useState } from "react";
import type { War3Alert, XpScenes } from "@/lib/game/match/war3";
import { faceCrop, PORTRAITS, portraitSrc } from "@/lib/game/match/war3Art";
import { RACE_ACTIONS, RACE_SKILLS, ULTIMATE_LEVEL } from "@/lib/game/match/war3Races";
import { BoltIcon, FeatherIcon, LockIcon, MouseIcon, RaceEmblem, WardIcon } from "./war3Icons";
import css from "./War3.module.scss";

/** The race's face for the panel's ring, under `portraits` (the page's pictures folder); its emblem without one. */
export function RaceFace({ race, portraits }: { race: number; portraits: string | undefined }) {
  const src = portraitSrc(race, portraits);
  const crop = faceCrop(race);
  // A picture the page can't load falls back to the emblem, once for each picture.
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || !crop || failed === src) return <RaceEmblem race={race} />;
  const style = {
    "--face-width": crop.width,
    "--face-shift": crop.shift,
    "--face-lift": PORTRAITS[race]!.lift,
  } as CSSProperties;
  return <img className={css.face} src={src} alt="" draggable={false} style={style} onError={() => setFailed(src)} />;
}

const CUT_TONES: Readonly<Record<XpScenes["tone"], string | undefined>> = {
  gain: undefined,
  lost: css.cutLost,
  level: css.cutLevel,
};

/**
 * XP just gained or lost, or a level gained, as a TV cut-in over the face (design/radar-extras.html's TV, small):
 * static, the sum (or the level) large, static, why, static, and the face again. It runs on CSS alone, as long as the
 * panel shows the gain (XP_SHOW_MS), and starts again with each new part (keyed by the gain). Without motion it holds
 * the first scene. For the eyes only: the panel says the same to a screen reader.
 */
export function XpCut({ scenes, symbol }: { scenes: XpScenes; symbol?: "revive" | "ready" }) {
  const { first, why } = scenes;
  return (
    <span className={`${css.cut} ${CUT_TONES[scenes.tone] ?? ""}`} aria-hidden="true">
      <span className={css.cutScreen}>
        <span className={css.cutScene}>
          {symbol === "revive" ? (
            <svg className={css.pulse} viewBox="0 0 36 32">
              <path d="M0 17h8l4-9 5 19 5-24 5 14h9" pathLength="1" />
            </svg>
          ) : symbol === "ready" ? (
            <BoltIcon />
          ) : (
            <b className={first.big.length > 4 ? css.cutBigLong : css.cutBig}>{first.big}</b>
          )}
          <small>{first.small}</small>
        </span>
        {why.length > 0 && (
          <span className={`${css.cutScene} ${css.cutWhy}`}>
            {why.map((line, i) => (
              <span key={i}>{line}</span>
            ))}
          </span>
        )}
      </span>
      <span className={css.cutStatic} />
    </span>
  );
}

/** Keep the reviver's name beside the portrait, where even a clan tag has room. */
export function alertContent(alert: War3Alert, race: number, levelUp: number | null) {
  switch (alert.kind) {
    case "revive":
      return {
        title: "Revived",
        detail: `By ${alert.by}`,
        cut: <XpCut symbol="revive" scenes={{ tone: "gain", first: { big: "", small: "Alive" }, why: ["Revived"] }} />,
      };
    case "health":
      return {
        title: levelUp === null ? "Bonus health" : `Level ${levelUp}`,
        detail: `+${alert.hp} HP`,
        cut: <XpCut scenes={{ tone: "gain", first: { big: `+${alert.hp}`, small: "HP" }, why: ["Health", "bonus"] }} />,
      };
    case "ready":
      return {
        title: `${RACE_SKILLS[race]?.ultimate ?? "Ultimate"} ready`,
        detail: "Middle-click to cast",
        cut: (
          <XpCut
            symbol="ready"
            scenes={{ tone: "level", first: { big: "", small: "Ready" }, why: ["Ultimate", "ready"] }}
          />
        ),
      };
  }
}

const ACTION_ICONS: Readonly<Record<number, ComponentType>> = { 1: FeatherIcon, 6: WardIcon };

/** The ultimate's slot and the race key's, for our own panel. None without a race. */
export function ActionSlots({ race, level, ready }: { race: number; level: number; ready: boolean }) {
  if (race === 0) return null;
  const ultimate = RACE_SKILLS[race]?.ultimate ?? "Ultimate";
  const locked = level < ULTIMATE_LEVEL;
  const lit = ready && !locked;
  const state = locked ? `opens at level ${ULTIMATE_LEVEL}` : lit ? "ready" : "not ready";
  const action = RACE_ACTIONS[race];
  const ActionIcon = ACTION_ICONS[race];
  return (
    <span className={css.slots}>
      <span
        className={`${css.slot} ${lit ? css.slotReady : css.slotIdle}`}
        role="img"
        aria-label={`${ultimate}, ${state}: middle click`}
      >
        {locked ? <LockIcon /> : <BoltIcon />}
        <kbd className={css.slotKey}>
          <MouseIcon />
        </kbd>
        <small className={css.slotName}>{locked ? `Level ${ULTIMATE_LEVEL}` : ultimate}</small>
      </span>
      {action && ActionIcon && (
        <span className={css.slot} role="img" aria-label={`${action.name}: H`}>
          <ActionIcon />
          <kbd className={css.slotKey}>H</kbd>
          <small className={css.slotName}>{action.name}</small>
        </span>
      )}
    </span>
  );
}
