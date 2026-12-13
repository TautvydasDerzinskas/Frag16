// Frag16 Server's vote kick (apps/server/native/plugins/votekick.sma and votekick.inc): whether this player may start
// one, as the plugin sends it in StatusValue slots 42 and 43 each time it changes, the value before the state. CS
// clients ignore slots from 8 up. The HUD shows a button for it while we're dead, which runs VOTE_KICK_COMMAND; the
// vote itself is a plugin menu (1 yes, 2 no). Pure, so it is unit tested.

export const VOTE_KICK_SLOTS = { state: 42, value: 43 } as const;
export const VOTE_KICK_COMMAND = "votekick";

export const isVoteKickSlot = (index: number): boolean =>
  index === VOTE_KICK_SLOTS.state || index === VOTE_KICK_SLOTS.value;

/**
 * "hidden" while alive or not on a team. "ready" to start one; otherwise why not: kills still needed, a wait (seconds),
 * a vote already running, or a team too small (`value` the humans it needs; 0 when there is no one to vote off).
 */
export type VoteKickState = "hidden" | "ready" | "kills" | "wait" | "running" | "team";

/** By the plugin's numbers (VK_HIDDEN to VK_TEAM). */
const STATES: readonly VoteKickState[] = ["hidden", "ready", "kills", "wait", "running", "team"];

export type VoteKick = {
  state: VoteKickState;
  value: number;
  /** When the value came (ms, the reducer's clock): a wait counts down from it. */
  at: number;
};

/** One slot into the state; the same object when nothing changed. */
export function applyVoteKickSlot(voteKick: VoteKick | null, index: number, value: number, now: number): VoteKick {
  const before = voteKick ?? { state: "hidden", value: 0, at: now };
  const n = value & 0xffff;
  if (index === VOTE_KICK_SLOTS.value) return { ...before, value: n, at: now };
  const state = STATES[n] ?? "hidden";
  return state === before.state && voteKick ? voteKick : { ...before, state };
}

export type VoteKickButton = {
  ready: boolean;
  /** Why it can't be pressed now, short enough for the spectator bar; null when it can. */
  reason: string | null;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * What the HUD's button shows at `now`, or null when it isn't shown. Only the server makes it ready: a wait stays at
 * its last second until the server's next word, which comes within a second.
 */
export function voteKickButton(voteKick: VoteKick | null, now: number): VoteKickButton | null {
  if (!voteKick || voteKick.state === "hidden") return null;
  switch (voteKick.state) {
    case "ready":
      return { ready: true, reason: null };
    case "kills":
      return { ready: false, reason: `${plural(voteKick.value, "more kill", "more kills")} needed` };
    case "wait": {
      const left = Math.max(1, Math.ceil((voteKick.at + voteKick.value * 1000 - now) / 1000));
      return { ready: false, reason: `again in ${clock(left)}` };
    }
    case "running":
      return { ready: false, reason: "a vote is on" };
    case "team":
      return {
        ready: false,
        reason: voteKick.value > 0 ? `needs ${voteKick.value} players on your team` : "no one to vote off",
      };
  }
}
