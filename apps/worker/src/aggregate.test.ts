import type { RoundReport } from "@outpost/protocol";
import { describe, expect, it } from "vitest";
import { aggregate, type Incoming, periodOf } from "./aggregate";

type P = RoundReport["players"][number];
const pl = (over: Partial<P>): P => ({
  uid: 1,
  connId: null,
  accountId: null,
  team: "CT",
  k: 0,
  d: 0,
  hs: 0,
  dmg: 0,
  plant: 0,
  defuse: 0,
  alive: true,
  ...over,
});
const round = (
  players: P[],
  over: Partial<RoundReport> = {},
  receivedAt = Date.parse("2026-12-12T21:00:00Z"),
): Incoming => ({
  streamId: "1-0",
  receivedAt,
  report: {
    serverId: "srv_aaaaaaaaaaaa",
    sessionId: "ses_abcd",
    seq: 1,
    map: "de_dust2",
    round: 1,
    startedAt: "2026-12-12T20:00:00Z",
    endedAt: "2026-12-12T20:02:00Z",
    winner: "CT",
    players,
    kills: [],
    ...over,
  },
});

describe("aggregate", () => {
  it("credits accounts and their clans for all-time and the month", () => {
    const clanOf = new Map([
      ["usr_a", "cln_x"],
      ["usr_b", null],
    ]);
    const { players, clans } = aggregate(
      [
        round([
          pl({ accountId: "usr_a", k: 3, hs: 1, defuse: 1 }),
          pl({ uid: 2, accountId: "usr_b", team: "T", d: 1, plant: 1 }),
          pl({ uid: 3, k: 5 }),
        ]),
      ],
      clanOf,
    );
    expect(players.map((r) => `${r.id}/${r.period}`)).toEqual([
      "usr_a/2026-12",
      "usr_a/all",
      "usr_b/2026-12",
      "usr_b/all",
    ]);
    const a = players.find((r) => r.id === "usr_a" && r.period === "all")!;
    expect(a).toMatchObject({ rounds: 1, wins: 1, kills: 3, headshots: 1, defuses: 1, points: 3 * 2 + 1 + 1 + 3 });
    const b = players.find((r) => r.id === "usr_b" && r.period === "all")!;
    expect(b).toMatchObject({ rounds: 1, wins: 0, deaths: 1, plants: 1, points: 2 });
    expect(clans.map((r) => `${r.id}/${r.period}/${r.kills}`)).toEqual(["cln_x/2026-12/3", "cln_x/all/3"]);
  });

  it("skips guests and unknown accounts", () => {
    const { players } = aggregate([round([pl({ k: 9 }), pl({ accountId: "usr_ghost", k: 9 })])], new Map());
    expect(players).toEqual([]);
  });

  it("merges a reconnected player's two entries into one round", () => {
    const { players } = aggregate(
      [
        round([
          pl({ uid: 4, accountId: "usr_a", k: 1, team: "SPEC" }),
          pl({ uid: 9, accountId: "usr_a", k: 2, team: "CT" }),
        ]),
      ],
      new Map([["usr_a", null]]),
    );
    expect(players.find((r) => r.period === "all")).toMatchObject({ rounds: 1, wins: 1, kills: 3 });
  });

  it("sums several rounds per account", () => {
    const rs = [
      round([pl({ accountId: "usr_a", k: 1 })]),
      round([pl({ accountId: "usr_a", k: 2 })], { seq: 2, winner: "T" }),
    ];
    const all = aggregate(rs, new Map([["usr_a", null]])).players.find((r) => r.period === "all")!;
    expect(all).toMatchObject({ rounds: 2, wins: 1, kills: 3 });
  });

  it("dates a round by when it ended, capped at arrival", () => {
    expect(periodOf(round([], { endedAt: "2026-11-30T23:59:00Z", startedAt: "2026-11-30T23:58:00Z" }))).toBe("2026-11");
    expect(periodOf(round([], { endedAt: "2027-01-01T00:01:00Z" }, Date.parse("2026-12-31T23:59:00Z")))).toBe(
      "2026-12",
    );
  });
});
