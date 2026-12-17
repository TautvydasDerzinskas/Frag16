// The round clock's text, for the score strip (components/game/overlay/Clock) and the Esc menu's live line: minutes
// and seconds left in the round, and BOMB once the bomb is planted, with the time left on its fuse where the server
// sends it. Pure, so it is tested.
import type { Hud } from "./state";

/** Minutes and seconds left, rounded up: 2:05 until the last fraction of the 125th second has gone. */
export function formatClock(msLeft: number): string {
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const warmupText = (seconds: number) => `WARMUP ${formatClock(seconds * 1000)}`;

/** The clock at `now`, or null before the first clock message. */
export function clockText(
  hud: Pick<Hud, "roundEndsAt" | "warmupSeconds" | "bomb" | "bombEndsAt">,
  now: number,
): string | null {
  if (hud.warmupSeconds !== null) return warmupText(hud.warmupSeconds);
  if (hud.bomb === "planted") return hud.bombEndsAt === null ? "BOMB" : `BOMB ${formatClock(hud.bombEndsAt - now)}`;
  return hud.roundEndsAt === null ? null : formatClock(hud.roundEndsAt - now);
}
