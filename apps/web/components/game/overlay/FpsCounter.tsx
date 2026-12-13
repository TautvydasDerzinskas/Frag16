"use client";

// The FPS counter (design/hud-fps.html, option A): a glass tag under the radar with the engine's frames a second and a
// dot for how that is (green at 60 and more, amber from 30, red below). Shift+F or F8 shows and hides it, with a short
// note under the clock to say so.
import { useEffect, useState } from "react";
import { fpsBand, type FrameCounter } from "@/lib/game/engine/frames";
import css from "./Overlay.module.scss";
import { useShowing } from "./useShowing";

/** The number is redrawn this often: often enough to see a dip, slowly enough to read. */
const REDRAW_MS = 500;

export function FpsTag({ frames }: { frames: FrameCounter }) {
  const [fps, setFps] = useState(() => frames.fps(performance.now()));
  useEffect(() => {
    const tick = setInterval(() => setFps(frames.fps(performance.now())), REDRAW_MS);
    return () => clearInterval(tick);
  }, [frames]);
  return (
    <div className={css.fps} data-band={fpsBand(fps)}>
      <span className={css.fpsDot} />
      <b>{fps}</b>
      <small>FPS</small>
    </div>
  );
}

/** A press of the counter's key: whether it's on now, and when (ms, Date.now() based). */
export type FpsToggle = { on: boolean; at: number };

/** How long the note shows after a press. */
const NOTE_MS = 1800;

export function FpsNote({ toggle }: { toggle: FpsToggle | null }) {
  const showing = useShowing(toggle?.at ?? null, NOTE_MS);
  if (!toggle || !showing) return null;
  return (
    <div key={toggle.at} className={css.fpsNote} role="status">
      FPS counter {toggle.on ? "on" : "off"}
      <kbd>Shift</kbd>
      <kbd>F</kbd>
      <span>or</span>
      <kbd>F8</kbd>
    </div>
  );
}
