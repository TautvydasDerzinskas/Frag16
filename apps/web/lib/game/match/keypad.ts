// The planting and defusing keypad (design/hud-bomb-progress.html, option B, and design/hud-bomb-too-late.html): the
// game's progress bar (BarTime) as the bomb's keypad under the crosshair. Arming types a code in digit by digit,
// defusing clears it, and when the round clock or the bomb's fuse will run out first, the keypad says so from the
// start: plainly for a plant, with a joke on a sticker for a defuse. Pure, so each part is tested.
import type { TeamName } from "./messages";

/** A progress bar the server started: planting, defusing, or a plugin's own wait. */
export type ProgressBar = {
  /** Numbered, so each bar draws afresh. */
  id: number;
  /** Its whole length, as the server sent it. */
  seconds: number;
  /** When it started (ms, Date.now() based): before its message, for one a spectator joins part-way (BarTime2). */
  startedAt: number;
  /** When it fills. */
  endsAt: number;
  /** When the server stopped it early (let go, moved away, killed); null while it runs. */
  stoppedAt: number | null;
};

/** A stop this close to the bar's end is the server tidying up after it filled, not a stop. */
const STOP_MARGIN_MS = 150;

/**
 * The bar after a BarTime (`percent` 0) or a BarTime2 (`percent` of it already done, for a spectator who starts
 * watching part-way). `seconds` 0 stops the bar that runs.
 */
export function withBarTime(
  bar: ProgressBar | null,
  seconds: number,
  percent: number,
  now: number,
): ProgressBar | null {
  if (seconds <= 0) {
    if (!bar || bar.stoppedAt !== null || now >= bar.endsAt - STOP_MARGIN_MS) return bar;
    return { ...bar, stoppedAt: now };
  }
  const length = seconds * 1000;
  const startedAt = now - (length * Math.min(100, Math.max(0, percent))) / 100;
  return { id: (bar?.id ?? 0) + 1, seconds, startedAt, endsAt: startedAt + length, stoppedAt: null };
}

/** What a bar is for: arming the bomb, defusing it with a kit or without, or a plugin's own wait. */
export type KeypadAct = "arm" | "defuse-kit" | "defuse" | "wait";

/** The game arms the bomb in three seconds (C4_ARMING_ON_TIME). */
export const ARM_SECONDS = 3;
/** A kit halves a defuse, from ten seconds to five. */
export const KIT_DEFUSE_SECONDS = 5;

export type ActContext = {
  /** The team of whoever plants or defuses: ours, or that of the player watched in first person. */
  team: TeamName | undefined;
  /** Whether the bomb is planted as the bar starts. */
  planted: boolean;
  /** Zombie Plague has no bomb: a bar there is a plugin's. */
  zombie: boolean;
};

/** What a bar is for, as it starts. A terrorist's three seconds before the plant, a CT's bar after it. */
export function keypadAct(bar: ProgressBar, { team, planted, zombie }: ActContext): KeypadAct {
  if (zombie) return "wait";
  if (!planted && team === "T" && bar.seconds === ARM_SECONDS) return "arm";
  if (planted && team === "CT") return bar.seconds <= KIT_DEFUSE_SECONDS ? "defuse-kit" : "defuse";
  return "wait";
}

export const isDefuse = (act: KeypadAct): boolean => act === "defuse" || act === "defuse-kit";

/**
 * A finish later than its deadline by more than this is too late. The round clock and the fuse arrive in whole
 * seconds, so a closer call shows the plain keypad rather than risk a wrong "too late".
 */
export const LATE_MARGIN_MS = 300;

/**
 * Whether the bar can't fill in time: arming before the round clock runs out, defusing before the fuse does. A
 * deadline the HUD doesn't know (no round clock yet, a server that doesn't send the fuse) is never too late.
 */
export function tooLate(
  bar: ProgressBar,
  act: KeypadAct,
  hud: { roundEndsAt: number | null; bombEndsAt: number | null },
): boolean {
  const deadline = act === "arm" ? hud.roundEndsAt : isDefuse(act) ? hud.bombEndsAt : null;
  return deadline !== null && bar.endsAt - deadline > LATE_MARGIN_MS;
}

/**
 * Whether a kit would have beaten the fuse, for a defuse without one: the sticker may then say so. Like tooLate, a
 * near thing doesn't count.
 */
export function kitWouldMakeIt(bar: ProgressBar, act: KeypadAct, bombEndsAt: number | null): boolean {
  return (
    act === "defuse" && bombEndsAt !== null && bar.startedAt + KIT_DEFUSE_SECONDS * 1000 - bombEndsAt <= LATE_MARGIN_MS
  );
}

/**
 * What the sticker on a too-late defuse says (design/hud-bomb-too-late.html, sticker A). `noKit`: only for a defuse
 * without a kit, when a kit would have made it.
 */
export const SAYINGS: readonly { text: string; noKit?: true }[] = [
  { text: "Hope dies last" },
  { text: "Should've bought the kit", noKit: true },
  { text: "Maybe it's a dud?" },
  { text: "Bold. Very bold." },
  { text: "It's the thought that counts" },
  { text: "Cut the red one!" },
  { text: "Pray harder" },
  { text: "Tell the team I tried" },
  { text: "Math was never my thing" },
  { text: "Faith over physics" },
];

/** The sticker's saying for a defuse, picked by `seed` (the bar's start): one at random, the same on every redraw. */
export function stickerSaying(seed: number, kitWould: boolean): string {
  const fits = SAYINGS.filter((s) => !s.noKit || kitWould);
  return fits[Math.floor(Math.abs(seed)) % fits.length]!.text;
}

/** A stopped bar drains away in this long. */
export const DRAIN_MS = 250;
/** ARMED or SAFE shows this long once the bar fills. */
export const DONE_MS = 1400;

/** Running, draining away after a stop, showing ARMED or SAFE once full, or gone. */
export type KeypadPhase = "running" | "stopped" | "done" | "gone";

/**
 * Where the keypad is at `now`. `bombGone`: a defuse's bomb has gone (defused, exploded, or the round ended); before
 * the bar was nearly full that means it blew, and the keypad goes with it.
 */
export function keypadPhase(bar: ProgressBar, act: KeypadAct, now: number, bombGone = false): KeypadPhase {
  if (bar.stoppedAt !== null) return now - bar.stoppedAt < DRAIN_MS ? "stopped" : "gone";
  if (isDefuse(act) && bombGone && now < bar.endsAt - LATE_MARGIN_MS) return "gone";
  if (now < bar.endsAt && !(isDefuse(act) && bombGone)) return "running";
  // A plugin's wait has no word to show when it's done.
  if (act === "wait") return "gone";
  return now - Math.min(now, bar.endsAt) < DONE_MS ? "done" : "gone";
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** How far along the bar is at `now` (0–1); a stopped one stays where it stopped. */
export function barProgress(bar: ProgressBar, now: number): number {
  const length = bar.endsAt - bar.startedAt;
  return length > 0 ? clamp01(((bar.stoppedAt ?? now) - bar.startedAt) / length) : 1;
}

/** The seconds left at `now`, to a tenth. */
export const secondsLeft = (bar: ProgressBar, now: number): string =>
  (Math.max(0, bar.endsAt - Math.min(now, bar.stoppedAt ?? now)) / 1000).toFixed(1);

export const CODE_LENGTH = 7;

/** The digits lit at `progress`: arming types them in one by one, defusing clears them one by one. */
export function digitsLit(act: KeypadAct, progress: number): number {
  const typed = Math.min(CODE_LENGTH, Math.floor(clamp01(progress) * CODE_LENGTH));
  return isDefuse(act) ? CODE_LENGTH - typed : typed;
}

/** A code of CODE_LENGTH digits for a bar, the same every time for the same `seed` (the bar's start). */
export function keypadCode(seed: number): string {
  let n = Math.floor(Math.abs(seed)) % 2147483647 || 1;
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    // Park and Miller's generator: plenty for a code that only has to look different each time.
    // Its high digits: the low ones of nearby seeds repeat.
    n = (n * 48271) % 2147483647;
    code += String(Math.floor((n / 2147483647) * 10));
  }
  return code;
}

/** The keypad's top line: what's happening. */
export function keypadTitle(act: KeypadAct, phase: KeypadPhase): string {
  if (phase === "stopped") return "STOPPED";
  if (act === "arm") return phase === "done" ? "ARMED" : "ARMING";
  if (act === "wait") return "PLEASE WAIT";
  return phase === "done" ? "DISARMED" : `DISARMING · ${act === "defuse-kit" ? "KIT" : "NO KIT"}`;
}
