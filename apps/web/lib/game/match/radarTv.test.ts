import { describe, expect, it } from "vitest";
import {
  forecast,
  type ForecastSeed,
  type Luck,
  luckOf,
  nextRound,
  reelsFor,
  TV_MAX_MS,
  TV_TIMES,
  tvFor,
  tvNextChange,
  tvScene,
  tvSceneOf,
  verdict,
} from "./radarTv";
import { roundResult } from "./roundEnd";
import type { RoundEnd } from "./state";

const seed = (round: number, team: "T" | "CT" = "T"): ForecastSeed => ({
  server: "Friday 5v5",
  map: "de_dust2",
  round,
  team,
});

describe("the luck roulette", () => {
  it("lands every teammate on the same forecast, with nothing sent between them", () => {
    for (let round = 1; round <= 30; round++) {
      expect(forecast(seed(round))).toBe(forecast({ ...seed(round) }));
      expect(reelsFor(seed(round))).toEqual(reelsFor({ ...seed(round), map: "DE_DUST2" }));
    }
  });

  it("stops the reels on the forecast", () => {
    for (let round = 1; round <= 200; round++) {
      for (const team of ["T", "CT"] as const)
        expect(luckOf(reelsFor(seed(round, team)))).toBe(forecast(seed(round, team)));
    }
  });

  it("gives every kind of round, about as often as it says", () => {
    const counts: Record<Luck, number> = { lucky: 0, even: 0, unlucky: 0 };
    const rounds = 3000;
    for (let round = 1; round <= rounds; round++) counts[forecast(seed(round))]++;
    expect(counts.lucky / rounds).toBeCloseTo(0.36, 1);
    expect(counts.even / rounds).toBeCloseTo(0.28, 1);
    expect(counts.unlucky / rounds).toBeCloseTo(0.36, 1);
  });

  it("differs between rounds, teams and servers", () => {
    const of = (s: ForecastSeed) => reelsFor(s).join();
    const rounds = new Set(Array.from({ length: 20 }, (_, i) => of(seed(i + 1))));
    expect(rounds.size).toBeGreaterThan(4);
    const sides = Array.from({ length: 20 }, (_, i) => of(seed(i + 1, "T")) === of(seed(i + 1, "CT")));
    expect(sides.filter(Boolean).length).toBeLessThan(15);
    const servers = Array.from(
      { length: 20 },
      (_, i) => of(seed(i + 1)) === of({ ...seed(i + 1), server: "Office LAN" }),
    );
    expect(servers.filter(Boolean).length).toBeLessThan(15);
  });

  it("reads two clovers as lucky, two skulls as unlucky and anything else as even", () => {
    expect(luckOf(["clover", "dice", "clover"])).toBe("lucky");
    expect(luckOf(["skull", "skull", "clover"])).toBe("unlucky");
    expect(luckOf(["clover", "dice", "skull"])).toBe("even");
    expect(luckOf(["dice", "dice", "dice"])).toBe("even");
  });

  it("judges a forecast by the round's result", () => {
    expect(verdict("lucky", "T", "T")).toBe("called");
    expect(verdict("lucky", "CT", "T")).toBe("ran-out");
    expect(verdict("unlucky", "CT", "CT")).toBe("beat");
    expect(verdict("unlucky", "T", "CT")).toBe("called");
    expect(verdict("even", "T", "T")).toBeNull();
    expect(verdict("lucky", null, "T")).toBeNull();
  });

  it("numbers the next round from the score", () => {
    expect(nextRound({ T: 0, CT: 0 })).toBe(1);
    expect(nextRound({ T: 4, CT: 3 })).toBe(8);
  });
});

describe("the radar's TV", () => {
  it("waits for the blast, then shows the result, the next round, the spin and the luck, then goes off", () => {
    expect(tvScene(0, true)).toBeNull();
    expect(tvScene(TV_TIMES.result - 1, true)).toBeNull();
    expect(tvScene(TV_TIMES.result, true)).toBe("result");
    expect(tvScene(TV_TIMES.next, true)).toBe("next");
    expect(tvScene(TV_TIMES.spin, true)).toBe("spin");
    expect(tvScene(TV_TIMES.luck, true)).toBe("luck");
    expect(tvScene(TV_MAX_MS - 1, true)).toBe("luck");
    expect(tvScene(TV_MAX_MS, true)).toBeNull();
  });

  it("stays on the next round without the roulette", () => {
    expect(tvScene(TV_TIMES.spin, false)).toBe("next");
    expect(tvScene(TV_TIMES.luck + 1000, false)).toBe("next");
  });

  it("fits the roulette in the game's 5 seconds after a round and its default 6 of freeze time", () => {
    expect(TV_TIMES.luck).toBeLessThan(11_000);
    expect(TV_TIMES.result).toBeLessThan(TV_TIMES.next);
    expect(TV_TIMES.next).toBeLessThan(TV_TIMES.spin);
    expect(TV_TIMES.spin).toBeLessThan(TV_TIMES.luck);
  });

  it("switches on for a round's result, not for the game starting", () => {
    expect(tvFor(roundResult("#Terrorists_Win"))).toBe(true);
    expect(tvFor(roundResult("#Round_Draw"))).toBe(true);
    expect(tvFor(roundResult("#Game_Commencing"))).toBe(false);
    expect(tvFor(null)).toBe(false);
  });

  it("goes off as the next round goes live", () => {
    const end: RoundEnd = { id: 3, at: 10_000, result: roundResult("#CTs_Win"), stats: null };
    expect(tvSceneOf(end, 10_000 + TV_TIMES.next, true)).toBe("next");
    expect(tvSceneOf({ ...end, live: 17_000 }, 10_000 + TV_TIMES.next, true)).toBeNull();
    expect(tvSceneOf({ ...end, result: null }, 10_000 + TV_TIMES.next, true)).toBeNull();
    expect(tvSceneOf(null, 10_000, true)).toBeNull();
  });

  it("knows when it changes next", () => {
    expect(tvNextChange(-50)).toBe(TV_TIMES.result);
    expect(tvNextChange(TV_TIMES.result)).toBe(TV_TIMES.next);
    expect(tvNextChange(TV_TIMES.luck)).toBe(TV_MAX_MS);
    expect(tvNextChange(TV_MAX_MS)).toBeNull();
  });
});
