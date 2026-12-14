"use client";

// The planting and defusing keypad under the crosshair, in place of the game's progress bar
// (design/hud-bomb-progress.html, option B, and design/hud-bomb-too-late.html; lib/game/match/keypad.ts): green while
// arming, blue while defusing. Arming types a code in, defusing clears it. A plant the round clock will beat says so
// across the keypad's foot; a defuse the bomb will beat gets a sticker with a joke on it, slapped on the keypad's
// corner (sticker A). The line under the code is one CSS animation, set up once per bar; the digits and the seconds
// tick ten times a second while it runs.
import { type CSSProperties, useEffect, useState } from "react";
import { SPEC } from "@/lib/game/engine/spectator";
import {
  barProgress,
  CODE_LENGTH,
  digitsLit,
  isDefuse,
  keypadAct,
  keypadCode,
  keypadPhase,
  keypadTitle,
  kitWouldMakeIt,
  type ProgressBar,
  secondsLeft,
  stickerSaying,
  tooLate,
} from "@/lib/game/match/keypad";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { StickerSkullIcon } from "./icons";
import css from "./Keypad.module.scss";

const TICK_MS = 100;
/** The digit just typed glows for this share of its step. */
const HOT_SHARE = 0.35;

function Pad({ store, bar, who }: { store: MatchStore; bar: ProgressBar; who: number }) {
  // What the bar is for is settled as it starts: the plant itself changes what the HUD knows of the bomb.
  const [start] = useState(() => {
    const s = store.get();
    const act = keypadAct(bar, {
      team: s.players[who]?.team,
      planted: s.hud.bomb === "planted",
      zombie: s.zombie !== null,
    });
    const at = Date.now();
    return { act, code: keypadCode(bar.startedAt), fillFrom: barProgress(bar, at), fillMs: bar.endsAt - at };
  });
  const { act, code } = start;
  const roundEndsAt = useMatch(store, (s) => s.hud.roundEndsAt);
  const bombEndsAt = useMatch(store, (s) => s.hud.bombEndsAt);
  const bombGone = useMatch(store, (s) => s.hud.bomb !== "planted");
  const [now, setNow] = useState(() => Date.now());
  const phase = keypadPhase(bar, act, now, isDefuse(act) && bombGone);
  const ticking = phase !== "gone";
  useEffect(() => {
    if (!ticking) return;
    const tick = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(tick);
  }, [ticking]);
  if (phase === "gone") return null;
  // The fuse can come a moment after a defuse starts, so this is read as it changes.
  const late = tooLate(bar, act, { roundEndsAt, bombEndsAt });
  const progress = phase === "done" ? 1 : barProgress(bar, now);
  const lit = digitsLit(act, progress);
  const step = (progress * CODE_LENGTH) % 1;
  const fill = { "--fill-from": start.fillFrom, "--fill-ms": `${Math.max(0, start.fillMs)}ms` } as CSSProperties;
  const tone = isDefuse(act) ? css.defuse : act === "wait" ? css.wait : "";
  return (
    <div className={`${css.keypad} ${tone} ${phase === "stopped" ? css.stopped : ""}`} role="status">
      <div className={css.top}>
        <span>{keypadTitle(act, phase)}</span>
        {phase === "running" && (
          <span className={css.seconds} aria-hidden="true">
            {secondsLeft(bar, now)} s
          </span>
        )}
      </div>
      {act !== "wait" &&
        (phase === "done" ? (
          <div className={`${css.lcd} ${css.word}`} aria-hidden="true">
            <b>{act === "arm" ? "ARMED" : "SAFE"}</b>
          </div>
        ) : (
          <div className={css.lcd} aria-hidden="true">
            {Array.from(code, (digit, i) => {
              const on = i < lit;
              const hot = act === "arm" && i === lit - 1 && step < HOT_SHARE;
              return (
                <b key={i} className={on ? (hot ? css.hot : undefined) : css.off}>
                  {on ? digit : "*"}
                </b>
              );
            })}
          </div>
        ))}
      <div className={`${css.line} ${phase === "done" ? css.full : ""}`} aria-hidden="true">
        <i style={fill} />
      </div>
      {late && act === "arm" && <div className={css.late}>TOO LATE · ROUND ENDS FIRST</div>}
      {late && isDefuse(act) && (
        <span className={css.sticker}>
          <StickerSkullIcon />
          <span>{stickerSaying(bar.startedAt, kitWouldMakeIt(bar, act, bombEndsAt))}</span>
        </span>
      )}
    </div>
  );
}

/**
 * The keypad while the server's progress bar runs: ours while alive, or that of the player a dead player or spectator
 * watches in first person (the server sends the bar to both).
 */
export function Keypad({ store, me, alive }: { store: MatchStore; me: number | null; alive: boolean }) {
  const bar = useMatch(store, (s) => s.progressBar);
  const who = useMatch(store, (s) =>
    alive ? me : s.spectator.mode === SPEC.inEye && s.spectator.target > 0 ? s.spectator.target : null,
  );
  if (!bar || who === null) return null;
  // Keyed by its start too: a preview builds each moment afresh, so its bar is always the first.
  return <Pad key={`${bar.id}:${bar.startedAt}`} store={store} bar={bar} who={who} />;
}
