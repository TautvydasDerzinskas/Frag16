// The planted bomb's fuse as the HUD shows it (design/hud-bomb-death.html, option D): a line across the top of the
// screen that burns in from both ends, and the clock reading BOMB m:ss. Pure, so the timings are unit tested.

/** The fuse turns red, and the clock beats, in its last ten seconds, as the bomb's beeps quicken. */
export const URGENT_FUSE_MS = 10_000;

export type FuseBurn = {
  /** How much of the line is left (0–1) when it starts to burn. */
  from: number;
  /** How long it burns from there to nothing (ms). */
  burnMs: number;
  /** How long until it turns red (ms); 0 if it already has. */
  urgentInMs: number;
};

/** The line's burn from `now`, for a bomb planted at `plantedAt` that explodes at `endsAt` (ms, Date.now() based). */
export function fuseBurn(plantedAt: number, endsAt: number, now: number): FuseBurn {
  const left = Math.max(0, endsAt - now);
  const total = endsAt - plantedAt;
  return {
    from: total > 0 ? Math.min(1, left / total) : 0,
    burnMs: left,
    urgentInMs: Math.max(0, left - URGENT_FUSE_MS),
  };
}

/** Whether a fuse with `msLeft` to go is in its last ten seconds (and still burning). */
export const fuseUrgent = (msLeft: number): boolean => msLeft > 0 && msLeft <= URGENT_FUSE_MS;
