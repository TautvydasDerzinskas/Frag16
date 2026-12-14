import { describe, expect, it } from "vitest";
import { replacedByUs, takeCentreText } from "./attach";
import { PRINT } from "./chat";
import {
  barProgress,
  CODE_LENGTH,
  digitsLit,
  DONE_MS,
  DRAIN_MS,
  keypadAct,
  keypadCode,
  keypadPhase,
  keypadTitle,
  kitWouldMakeIt,
  LATE_MARGIN_MS,
  type ProgressBar,
  SAYINGS,
  secondsLeft,
  stickerSaying,
  tooLate,
  withBarTime,
} from "./keypad";
import { decode, MessageReader } from "./messages";
import { previewState } from "./preview";
import { apply, initialState, withNewLife } from "./state";
import { MatchStore } from "./store";

const shorts = (...values: number[]) => Uint8Array.from(values.flatMap((v) => [v & 0xff, (v >> 8) & 0xff]));
const bar = (seconds: number, startedAt = 10_000): ProgressBar => withBarTime(null, seconds, 0, startedAt)!;

describe("the game's progress bar", () => {
  it("reads BarTime's seconds, and BarTime2's seconds and how far along it already is", () => {
    expect(decode.BarTime(new MessageReader(shorts(3)))).toEqual({ seconds: 3 });
    expect(decode.BarTime2(new MessageReader(shorts(10, 40)))).toEqual({ seconds: 10, percent: 40 });
  });

  it("starts a bar now, or part-way for a spectator who starts watching in first person", () => {
    expect(withBarTime(null, 3, 0, 10_000)).toEqual({
      id: 1,
      seconds: 3,
      startedAt: 10_000,
      endsAt: 13_000,
      stoppedAt: null,
    });
    // Four of a defuse's ten seconds are gone: six left.
    expect(withBarTime(bar(3), 10, 40, 20_000)).toEqual({
      id: 2,
      seconds: 10,
      startedAt: 16_000,
      endsAt: 26_000,
      stoppedAt: null,
    });
    expect(withBarTime(null, 10, 250, 20_000)?.startedAt).toBe(10_000);
  });

  it("stops a running bar at 0 seconds, but not one that has just filled or was already stopped", () => {
    const running = bar(3);
    expect(withBarTime(running, 0, 0, 11_500)).toEqual({ ...running, stoppedAt: 11_500 });
    // The server tidies up as the bomb is armed: the keypad shows ARMED, not STOPPED.
    expect(withBarTime(running, 0, 0, 12_950)).toBe(running);
    expect(withBarTime(running, 0, 0, 13_200)).toBe(running);
    const stopped = withBarTime(running, 0, 0, 11_500);
    expect(withBarTime(stopped, 0, 0, 11_700)).toBe(stopped);
    expect(withBarTime(null, 0, 0, 11_500)).toBeNull();
  });

  it("keeps the bar in the match, hides the game's own, and ends it with a new round or a new life", () => {
    let s = apply(initialState(), { name: "RoundTime", data: { seconds: 115 } }, 0);
    s = apply(s, { name: "BarTime", data: { seconds: 3 } }, 5000);
    expect(s.progressBar).toMatchObject({ id: 1, startedAt: 5000, endsAt: 8000 });
    expect(apply(s, { name: "BarTime", data: { seconds: 0 } }, 6000).progressBar?.stoppedAt).toBe(6000);
    expect(apply(s, { name: "BarTime2", data: { seconds: 10, percent: 50 } }, 6000).progressBar).toMatchObject({
      startedAt: 1000,
      endsAt: 11_000,
    });
    expect(apply(s, { name: "RoundTime", data: { seconds: 115 } }, 9000).progressBar).toBeNull();
    expect(withNewLife(s).progressBar).toBeNull();
    const store = new MatchStore();
    expect(replacedByUs(store, "BarTime", shorts(3))).toBe(true);
    expect(replacedByUs(store, "BarTime2", shorts(10, 40))).toBe(true);
  });

  it("keeps the bomb's fuse on the clock when a plant's bar ends at the plant", () => {
    let s = apply(initialState(), { name: "RoundTime", data: { seconds: 115 } }, 0);
    s = apply(s, { name: "BarTime", data: { seconds: 3 } }, 5000);
    s = apply(s, { name: "BombDrop", data: { x: 0, y: 0, z: 0, planted: true } }, 8000);
    s = apply(s, { name: "RoundTime", data: { seconds: 44 } }, 9000);
    expect(s.hud.bombEndsAt).toBe(53_000);
    expect(s.progressBar?.id).toBe(1);
  });

  it("leaves a defuse starting unsaid: the keypad says KIT or NO KIT", () => {
    const store = new MatchStore();
    const said = (text: string) => takeCentreText(store, { dest: PRINT.center, text, args: [] }, 7000);
    expect(said("#Defusing_Bomb_With_Defuse_Kit")).toBe(false);
    expect(said("#Defusing_Bomb_Without_Defuse_Kit")).toBe(false);
    expect(store.get().notice).toBeNull();
  });
});

describe("what the keypad is for", () => {
  const ctx = { team: "T" as const, planted: false, zombie: false };

  it("arms a terrorist's three seconds before the plant", () => {
    expect(keypadAct(bar(3), ctx)).toBe("arm");
    // Not a plant: a plugin's wait, or a terrorist once the bomb is down.
    expect(keypadAct(bar(5), ctx)).toBe("wait");
    expect(keypadAct(bar(3), { ...ctx, planted: true })).toBe("wait");
  });

  it("defuses a CT's bar once the bomb is down, with a kit in five seconds and without in ten", () => {
    expect(keypadAct(bar(5), { ...ctx, team: "CT", planted: true })).toBe("defuse-kit");
    expect(keypadAct(bar(10), { ...ctx, team: "CT", planted: true })).toBe("defuse");
    expect(keypadAct(bar(10), { ...ctx, team: "CT" })).toBe("wait");
  });

  it("leaves a bar plain for someone off a team, or on Zombie Plague, which has no bomb", () => {
    expect(keypadAct(bar(3), { ...ctx, team: undefined })).toBe("wait");
    expect(keypadAct(bar(3), { ...ctx, team: "SPECTATOR" })).toBe("wait");
    expect(keypadAct(bar(3), { ...ctx, zombie: true })).toBe("wait");
  });
});

describe("too late", () => {
  const plant = bar(3, 10_000);

  it("says a plant is too late when the round clock runs out before it's armed", () => {
    expect(tooLate(plant, "arm", { roundEndsAt: 11_000, bombEndsAt: null })).toBe(true);
    expect(tooLate(plant, "arm", { roundEndsAt: 20_000, bombEndsAt: null })).toBe(false);
  });

  it("says a defuse is too late when the fuse runs out first, kit or not", () => {
    const noKit = bar(10, 10_000);
    expect(tooLate(noKit, "defuse", { roundEndsAt: null, bombEndsAt: 17_000 })).toBe(true);
    expect(tooLate(noKit, "defuse", { roundEndsAt: null, bombEndsAt: 22_000 })).toBe(false);
    expect(tooLate(bar(5, 10_000), "defuse-kit", { roundEndsAt: null, bombEndsAt: 14_000 })).toBe(true);
    // The round clock doesn't matter once the bomb is down.
    expect(tooLate(noKit, "defuse", { roundEndsAt: 11_000, bombEndsAt: 30_000 })).toBe(false);
  });

  it("doesn't call a near thing, nor guess a deadline it doesn't know", () => {
    expect(tooLate(plant, "arm", { roundEndsAt: 13_000 - LATE_MARGIN_MS, bombEndsAt: null })).toBe(false);
    expect(tooLate(plant, "arm", { roundEndsAt: 13_000 - LATE_MARGIN_MS - 1, bombEndsAt: null })).toBe(true);
    expect(tooLate(plant, "arm", { roundEndsAt: null, bombEndsAt: null })).toBe(false);
    expect(tooLate(bar(10), "defuse", { roundEndsAt: 0, bombEndsAt: null })).toBe(false);
    expect(tooLate(plant, "wait", { roundEndsAt: 0, bombEndsAt: 0 })).toBe(false);
  });
});

describe("the too-late sticker", () => {
  const kitLine = "Should've bought the kit";

  it("says one of its sayings, picked by the bar's start, the same on every redraw", () => {
    const said = stickerSaying(123_456, false);
    expect(SAYINGS.map((s) => s.text)).toContain(said);
    expect(stickerSaying(123_456, false)).toBe(said);
    const all = new Set(Array.from({ length: 40 }, (_, i) => stickerSaying(i, true)));
    expect(all.size).toBe(SAYINGS.length);
    expect(stickerSaying(0, true)).toBe("Hope dies last");
  });

  it("brings up the kit only when a kit would have beaten the fuse", () => {
    const noKit = bar(10, 10_000);
    expect(kitWouldMakeIt(noKit, "defuse", 17_000)).toBe(true);
    expect(kitWouldMakeIt(noKit, "defuse", 14_000)).toBe(false);
    expect(kitWouldMakeIt(noKit, "defuse", 15_000 - LATE_MARGIN_MS)).toBe(true);
    expect(kitWouldMakeIt(noKit, "defuse", null)).toBe(false);
    expect(kitWouldMakeIt(bar(5, 10_000), "defuse-kit", 14_000)).toBe(false);
    const never = new Set(Array.from({ length: 40 }, (_, i) => stickerSaying(i, false)));
    expect(never.has(kitLine)).toBe(false);
    expect(never.size).toBe(SAYINGS.length - 1);
  });
});

describe("the keypad over time", () => {
  const plant = bar(3, 10_000);

  it("runs, then shows ARMED for a moment once full, then goes", () => {
    expect(keypadPhase(plant, "arm", 11_000)).toBe("running");
    expect(keypadPhase(plant, "arm", 13_000)).toBe("done");
    expect(keypadPhase(plant, "arm", 13_000 + DONE_MS - 1)).toBe("done");
    expect(keypadPhase(plant, "arm", 13_000 + DONE_MS)).toBe("gone");
  });

  it("drains away when stopped, leaving the code where it stopped", () => {
    const stopped = withBarTime(plant, 0, 0, 11_500)!;
    expect(keypadPhase(stopped, "arm", 11_600)).toBe("stopped");
    expect(keypadPhase(stopped, "arm", 11_500 + DRAIN_MS)).toBe("gone");
    expect(barProgress(stopped, 12_900)).toBe(0.5);
    expect(secondsLeft(stopped, 12_900)).toBe("1.5");
  });

  it("goes when the bomb blows under a defuse, and shows SAFE when it's defused as the bar fills", () => {
    const defuse = bar(10, 10_000);
    expect(keypadPhase(defuse, "defuse", 17_000, true)).toBe("gone");
    expect(keypadPhase(defuse, "defuse", 19_900, true)).toBe("done");
    expect(keypadPhase(defuse, "defuse", 20_100, true)).toBe("done");
    expect(keypadPhase(defuse, "defuse", 17_000, false)).toBe("running");
  });

  it("has no word for a plugin's wait once it's done", () => {
    expect(keypadPhase(bar(5, 10_000), "wait", 14_000)).toBe("running");
    expect(keypadPhase(bar(5, 10_000), "wait", 15_000)).toBe("gone");
  });

  it("counts the seconds down to a tenth, and the bar along from 0 to 1", () => {
    expect(barProgress(plant, 9000)).toBe(0);
    expect(barProgress(plant, 11_500)).toBe(0.5);
    expect(barProgress(plant, 20_000)).toBe(1);
    expect(secondsLeft(plant, 10_000)).toBe("3.0");
    expect(secondsLeft(plant, 11_240)).toBe("1.8");
    expect(secondsLeft(plant, 14_000)).toBe("0.0");
  });

  it("types the code in while arming and clears it while defusing", () => {
    expect(digitsLit("arm", 0)).toBe(0);
    expect(digitsLit("arm", 0.5)).toBe(3);
    expect(digitsLit("arm", 1)).toBe(CODE_LENGTH);
    expect(digitsLit("defuse", 0)).toBe(CODE_LENGTH);
    expect(digitsLit("defuse-kit", 0.5)).toBe(4);
    expect(digitsLit("defuse", 1)).toBe(0);
  });

  it("makes a code of seven digits, the same for the same bar and another for the next", () => {
    expect(keypadCode(10_000)).toMatch(/^\d{7}$/);
    expect(keypadCode(10_000)).toBe(keypadCode(10_000));
    expect(keypadCode(10_000)).not.toBe(keypadCode(10_001));
    expect(keypadCode(0)).toMatch(/^\d{7}$/);
    // Bars a moment apart start with different digits, not the same few every time.
    const firsts = new Set(Array.from({ length: 50 }, (_, i) => keypadCode(1_797_000_000_000 + i * 1237)[0]));
    expect(firsts.size).toBeGreaterThanOrEqual(6);
  });

  it("says what's happening on its top line", () => {
    expect(keypadTitle("arm", "running")).toBe("ARMING");
    expect(keypadTitle("arm", "done")).toBe("ARMED");
    expect(keypadTitle("defuse-kit", "running")).toBe("DISARMING · KIT");
    expect(keypadTitle("defuse", "running")).toBe("DISARMING · NO KIT");
    expect(keypadTitle("defuse", "done")).toBe("DISARMED");
    expect(keypadTitle("arm", "stopped")).toBe("STOPPED");
    expect(keypadTitle("wait", "running")).toBe("PLEASE WAIT");
  });
});

describe("the keypad in the HUD preview", () => {
  const at = 100_000;
  const late = (moment: Parameters<typeof previewState>[0]) => {
    const s = previewState(moment, at);
    const act = keypadAct(s.progressBar!, { team: "T", planted: s.hud.bomb === "planted", zombie: false });
    return tooLate(s.progressBar!, s.hud.bomb === "planted" ? "defuse" : act, s.hud);
  };

  it("arms just now, and with too little on the round clock", () => {
    expect(previewState("keypadArm", at).progressBar).toMatchObject({ seconds: 3, startedAt: at });
    expect(late("keypadArm")).toBe(false);
    expect(late("keypadArmLate")).toBe(true);
  });

  it("defuses with a kit in time, and without one too late", () => {
    expect(previewState("keypadKit", at)).toMatchObject({
      progressBar: { seconds: 5 },
      hud: { bomb: "planted", bombEndsAt: at + 12_000, defuser: true },
    });
    expect(late("keypadKit")).toBe(false);
    expect(previewState("keypadNoKit", at).progressBar?.seconds).toBe(10);
    expect(late("keypadNoKit")).toBe(true);
  });

  it("shows the bar of the teammate a dead player watches, joined part-way", () => {
    const s = previewState("keypadWatch", at);
    expect(s.spectator).toMatchObject({ mode: 4, target: 7 });
    expect(s.players[7]?.team).toBe("CT");
    expect(s.progressBar).toMatchObject({ seconds: 10, startedAt: at - 4000, endsAt: at + 6000 });
  });
});
