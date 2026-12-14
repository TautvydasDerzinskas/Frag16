import { describe, expect, it } from "vitest";
import { aliveCount, pips, PIPS_COUNTED, PIPS_THIN } from "./alive";
import { type Moment, previewPlayers, previewState } from "./preview";
import type { TeamName } from "./messages";
import { apply, initialState, type MatchState } from "./state";
import { SLOTS } from "./zombie";

type Message = Parameters<typeof apply>[1];

const run = (state: MatchState, ...messages: Message[]) => messages.reduce((s, m) => apply(s, m, 0), state);
const team = (player: number, team: TeamName): Message => ({ name: "TeamInfo", data: { player, team } });
const attrib = (player: number, dead: boolean): Message => ({
  name: "ScoreAttrib",
  data: { player, dead, bomb: false, vip: false },
});
const death = (killer: number, victim: number, weapon = "ak47"): Message => ({
  name: "DeathMsg",
  data: { killer, victim, headshot: false, weapon },
});
/** CBasePlayer::Spawn: the flags (alive) first, then the team. */
const spawn = (player: number, side: TeamName) => [attrib(player, false), team(player, side)];
/** CBasePlayer::TeamChangeUpdate: the team, then the flags as they stand. */
const joins = (player: number, side: TeamName, dead: boolean) => [team(player, side), attrib(player, dead)];
const slot = (index: number, value: number): Message => ({ name: "StatusValue", data: { index, value } });

/** Three terrorists (1–3) and two counter-terrorists (4, 5), all alive. */
const round = () =>
  run(initialState(), ...[1, 2, 3].flatMap((p) => spawn(p, "T")), ...[4, 5].flatMap((p) => spawn(p, "CT")));

const count = (s: MatchState, connected?: { index: number }[]) => aliveCount(s.players, s.zombie, connected);

describe("the players alive on each side", () => {
  it("counts each team's living players and all its players", () => {
    expect(count(round())).toEqual({ zombie: false, T: { alive: 3, players: 3 }, CT: { alive: 2, players: 2 } });
    expect(count(initialState())).toEqual({ zombie: false, T: { alive: 0, players: 0 }, CT: { alive: 0, players: 0 } });
  });

  it("takes a death off at once, and the server's dead flag after it", () => {
    let s = run(round(), death(4, 2));
    expect(count(s).T).toEqual({ alive: 2, players: 3 });
    s = run(s, attrib(2, true), attrib(5, true));
    expect(count(s)).toMatchObject({ T: { alive: 2, players: 3 }, CT: { alive: 1, players: 2 } });
  });

  it("brings everyone back when a new round or a restart spawns them", () => {
    let s = run(round(), death(4, 1), attrib(1, true), death(1, 5), attrib(5, true));
    expect(count(s)).toMatchObject({ T: { alive: 2 }, CT: { alive: 1 } });
    s = run(s, ...spawn(1, "T"), ...spawn(5, "CT"));
    expect(count(s)).toMatchObject({ T: { alive: 3, players: 3 }, CT: { alive: 2, players: 2 } });
  });

  it("counts a player who joins mid-round on the side, dead until they spawn", () => {
    let s = run(round(), ...joins(6, "CT", true));
    expect(count(s).CT).toEqual({ alive: 2, players: 3 });
    s = run(s, ...spawn(6, "CT"));
    expect(count(s).CT).toEqual({ alive: 3, players: 3 });
  });

  it("brings a player War3FT revives back mid-round", () => {
    let s = run(round(), death(1, 4), attrib(4, true));
    expect(count(s).CT.alive).toBe(1);
    s = run(s, ...spawn(4, "CT"));
    expect(count(s).CT.alive).toBe(2);
  });

  it("moves a living player whose team changes, such as by an admin, alive to the other side", () => {
    const s = run(round(), ...joins(3, "CT", false));
    expect(count(s)).toMatchObject({ T: { alive: 2, players: 2 }, CT: { alive: 3, players: 3 } });
  });

  it("leaves out spectators, players yet to pick a team and players who left", () => {
    let s = run(round(), ...joins(6, "SPECTATOR", true), team(7, "UNASSIGNED"));
    // A blank flag (no ScoreAttrib yet) is still no side's.
    s = run(s, team(8, "SPECTATOR"));
    expect(count(s)).toMatchObject({ T: { alive: 3, players: 3 }, CT: { alive: 2, players: 2 } });
    // A living terrorist goes to watch; a counter-terrorist leaves (the server sends UNASSIGNED).
    s = run(s, ...joins(3, "SPECTATOR", true), team(5, "UNASSIGNED"));
    expect(count(s)).toMatchObject({ T: { alive: 2, players: 2 }, CT: { alive: 1, players: 1 } });
  });

  it("counts only the players still in the game's own list, when it's given", () => {
    // Player 3 left during a map change, so the server never told us; the game's list no longer has them.
    const connected = [1, 2, 4, 5].map((index) => ({ index }));
    expect(count(round(), connected)).toMatchObject({ T: { alive: 2, players: 2 }, CT: { alive: 2, players: 2 } });
  });

  it("takes Zombie Plague's own zombies and humans, whatever teams they stand on", () => {
    // Before the first infection ZP's humans stand on both teams; the bridge counts them all as humans.
    let s = run(round(), slot(SLOTS.zombies, 0), slot(SLOTS.humans, 5));
    expect(count(s)).toEqual({ zombie: true, T: { alive: 0, players: 0 }, CT: { alive: 5, players: 5 } });
    // An infection is no death: the player lives on as a zombie, and the bridge counts them so.
    s = run(s, death(2, 4, "infection"), team(4, "T"), slot(SLOTS.zombies, 2), slot(SLOTS.humans, 3));
    expect(count(s)).toMatchObject({ T: { alive: 2 }, CT: { alive: 3 } });
    // A zombie killed for good.
    s = run(s, death(5, 2), attrib(2, true), slot(SLOTS.zombies, 1));
    expect(count(s)).toMatchObject({ T: { alive: 1, players: 1 }, CT: { alive: 3, players: 3 } });
  });
});

describe("a team's pips beside its score", () => {
  it("lights one for each living player and outlines the dead", () => {
    expect(pips({ alive: 3, players: 5 })).toEqual({ lit: 3, out: 2, count: null, thin: false });
    expect(pips({ alive: 0, players: 4 })).toEqual({ lit: 0, out: 4, count: null, thin: false });
    expect(pips({ alive: 0, players: 0 })).toEqual({ lit: 0, out: 0, count: null, thin: false });
  });

  it("adds the count past eight players, and draws thinner past ten", () => {
    expect(pips({ alive: 8, players: PIPS_COUNTED })).toMatchObject({ count: null });
    expect(pips({ alive: 6, players: PIPS_COUNTED + 1 })).toMatchObject({ lit: 6, out: 3, count: 6, thin: false });
    expect(pips({ alive: 12, players: 15 })).toEqual({ lit: 12, out: 3, count: 12, thin: true });
    expect(pips({ alive: 10, players: PIPS_THIN })).toMatchObject({ thin: false });
  });

  it("never lights more pips than the side has players", () => {
    // Zombie Plague counts only the living, and a count can run ahead of the scoreboard for a moment.
    expect(pips({ alive: 6, players: 5 })).toEqual({ lit: 5, out: 0, count: null, thin: false });
  });

  it("gives the round's sides from the match", () => {
    const { T, CT } = aliveCount(run(round(), death(4, 2)).players, null);
    expect([pips(T), pips(CT)]).toEqual([
      { lit: 2, out: 1, count: null, thin: false },
      { lit: 2, out: 0, count: null, thin: false },
    ]);
  });
});

describe("in the HUD preview", () => {
  const count = (moment: Moment) => {
    const s = previewState(moment, 100_000);
    return aliveCount(s.players, s.zombie, previewPlayers(moment));
  };

  it("puts out the pips of the players the kill feed shows dying", () => {
    expect(count("classic")).toEqual({ zombie: false, T: { alive: 1, players: 1 }, CT: { alive: 3, players: 3 } });
    expect(count("killFeed")).toEqual({ zombie: false, T: { alive: 0, players: 1 }, CT: { alive: 1, players: 3 } });
    expect(count("dead").CT).toEqual({ alive: 2, players: 3 });
  });

  it("fills both teams, so each side's count joins its pips", () => {
    const full = count("fullTeams");
    expect(full).toEqual({ zombie: false, T: { alive: 11, players: 16 }, CT: { alive: 14, players: 16 } });
    expect(pips(full.T)).toEqual({ lit: 11, out: 5, count: 11, thin: true });
  });
});
