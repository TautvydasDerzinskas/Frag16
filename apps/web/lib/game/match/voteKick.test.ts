import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { replacedByUs } from "./attach";
import { type KeyContext, routeKey } from "./keys";
import { DEFAULT_RULES } from "./buy";
import { previewState } from "./preview";
import { apply, initialState, playing, type MatchState } from "./state";
import { MatchStore } from "./store";
import {
  applyVoteKickSlot,
  isVoteKickSlot,
  VOTE_KICK_COMMAND,
  VOTE_KICK_SLOTS,
  type VoteKick,
  voteKickButton,
} from "./voteKick";

const plugins = join(import.meta.dirname, "../../../../outpost/native/plugins");
const rules = readFileSync(join(plugins, "votekick.inc"), "utf8");
const plugin = readFileSync(join(plugins, "votekick.sma"), "utf8");
const define = (name: string) => Number(new RegExp(`^#define ${name} (\\d+)`, "m").exec(rules)?.[1]);

const value = (index: number, v: number) => ({ name: "StatusValue" as const, data: { index, value: v } });
/** The plugin's two messages for a state: the value, then the state. */
const send = (s: MatchState, state: number, v: number, now: number) =>
  apply(apply(s, value(VOTE_KICK_SLOTS.value, v), now), value(VOTE_KICK_SLOTS.state, state), now);
const at = (state: VoteKick["state"], v = 0, when = 0): VoteKick => ({ state, value: v, at: when });
const ctx = (voteKick: boolean): KeyContext => ({
  menu: null,
  buy: { open: false, first: null },
  team: "T",
  rules: DEFAULT_RULES,
  buyZone: false,
  typing: false,
  preview: 0,
  grenade: null,
  voteKick,
  admin: null,
});

describe("vote kick", () => {
  it("reads the plugin's slots and states as votekick.inc numbers them", () => {
    expect(define("VK_SLOT_STATE")).toBe(VOTE_KICK_SLOTS.state);
    expect(define("VK_SLOT_VALUE")).toBe(VOTE_KICK_SLOTS.value);
    const states = ["VK_HIDDEN", "VK_READY", "VK_KILLS", "VK_WAIT", "VK_RUNNING", "VK_TEAM"].map(define);
    expect(states).toEqual([0, 1, 2, 3, 4, 5]);
    const expected: VoteKick["state"][] = ["hidden", "ready", "kills", "wait", "running", "team"];
    expect(states.map((n) => applyVoteKickSlot(null, VOTE_KICK_SLOTS.state, n, 0).state)).toEqual(expected);
    expect(plugin).toContain(`register_clcmd("${VOTE_KICK_COMMAND}", "cmd_votekick"`);
  });

  it("keeps the latest state, and when its value came", () => {
    let s = send(initialState(), 3, 300, 1000);
    expect(s.voteKick).toEqual({ state: "wait", value: 300, at: 1000 });
    expect(s.status.values).toEqual({});
    s = send(s, 1, 0, 2000);
    expect(s.voteKick).toEqual({ state: "ready", value: 0, at: 2000 });
    // The same state again keeps the object, so the HUD doesn't re-render for it.
    expect(applyVoteKickSlot(s.voteKick, VOTE_KICK_SLOTS.state, 1, 3000)).toBe(s.voteKick);
    expect(applyVoteKickSlot(null, VOTE_KICK_SLOTS.state, 99, 0).state).toBe("hidden");
  });

  it("keeps the plugin's slots from the game", () => {
    const store = new MatchStore();
    expect(isVoteKickSlot(VOTE_KICK_SLOTS.state) && isVoteKickSlot(VOTE_KICK_SLOTS.value)).toBe(true);
    expect(replacedByUs(store, "StatusValue", Uint8Array.of(VOTE_KICK_SLOTS.state, 1, 0))).toBe(true);
    expect(replacedByUs(store, "StatusValue", Uint8Array.of(VOTE_KICK_SLOTS.value, 44, 1))).toBe(true);
    // 44 is the admins' (admin.ts); the next is no one's.
    expect(replacedByUs(store, "StatusValue", Uint8Array.of(45, 1, 0))).toBe(false);
  });

  it("shows the button while the server allows a vote, and says why not otherwise", () => {
    expect(voteKickButton(null, 0)).toBeNull();
    expect(voteKickButton(at("hidden"), 0)).toBeNull();
    expect(voteKickButton(at("ready"), 0)).toEqual({ ready: true, reason: null });
    expect(voteKickButton(at("kills", 1), 0)).toEqual({ ready: false, reason: "1 more kill needed" });
    expect(voteKickButton(at("kills", 3), 0)?.reason).toBe("3 more kills needed");
    expect(voteKickButton(at("running"), 0)?.reason).toBe("a vote is on");
    expect(voteKickButton(at("team", 3), 0)?.reason).toBe("needs 3 players on your team");
    expect(voteKickButton(at("team", 0), 0)?.reason).toBe("no one to vote off");
  });

  it("counts a wait down from when it came, and leaves the end to the server", () => {
    const wait = at("wait", 192, 10_000);
    expect(voteKickButton(wait, 10_000)).toEqual({ ready: false, reason: "again in 3:12" });
    expect(voteKickButton(wait, 10_000 + 130_500)?.reason).toBe("again in 1:02");
    expect(voteKickButton(wait, 10_000 + 192_000)).toEqual({ ready: false, reason: "again in 0:01" });
    expect(voteKickButton(wait, 10_000 + 400_000)?.ready).toBe(false);
  });

  it("starts a vote with K only while the button is ready", () => {
    expect(routeKey("KeyK", true, ctx(true))).toEqual({ take: true, commands: [VOTE_KICK_COMMAND] });
    expect(routeKey("KeyK", true, ctx(false))).toEqual({ take: false });
    expect(routeKey("KeyK", true, { ...ctx(true), typing: true })).toEqual({ take: false });
  });

  it("is in the HUD preview: ready, waiting, needing kills, and the team's vote", () => {
    for (const [moment, state] of [
      ["dead", "ready"],
      ["deadWait", "wait"],
      ["deadWar3", "kills"],
    ] as const) {
      const s = previewState(moment, 100_000);
      expect(s.voteKick?.state).toBe(state);
      expect(playing(s, 5)).toBe(false);
    }
    expect(voteKickButton(previewState("deadWait", 100_000).voteKick, 100_000)?.reason).toBe("again in 3:12");
    const vote = previewState("voteKick", 100_000);
    expect(playing(vote, 5)).toBe(true);
    expect(vote.menu).toMatchObject({ kind: "text", keys: 0b11, closesAt: 130_000 });
    expect(vote.menu?.kind === "text" && vote.menu.menu.items.map((i) => i.label)).toEqual(["Yes", "No"]);
  });
});
