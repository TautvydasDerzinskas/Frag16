// The players still alive on each side, for the count beside the round clock (design/hud-scale-alive.html). Read from
// the scoreboard's teams and dead flags, which ReGameDLL keeps up to date for everyone: ScoreAttrib follows every
// spawn (a new round, a restart, War3FT's respawns), every death and every team change, so a player who joins
// mid-round arrives dead, and a player who leaves goes back to UNASSIGNED. Spectators are on no side. On Zombie Plague
// the sides are its zombies and humans, as the bridge counts them (zombie.ts): before the first infection its humans
// stand on both teams. Pure, so every case is unit tested.
import type { PlayerInfo } from "../engine/players";
import type { Player } from "./state";
import type { Zombie } from "./zombie";

/** One side: how many of its players are alive, and how many it has, the dead included. */
export type Side = { alive: number; players: number };

/**
 * T and CT. On Zombie Plague T are the zombies and CT the humans, as its teams and round score have them; it counts
 * only the living, so there `players` is `alive`.
 */
export type AliveCount = { zombie: boolean; T: Side; CT: Side };

/**
 * The players alive on each side. `connected`, the game's own player list, leaves out anyone who left without the
 * server telling us (across a map change, say), as the scoreboard does; without it, every player we know of counts.
 */
export function aliveCount(
  players: Readonly<Record<number, Player>>,
  zombie: Pick<Zombie, "zombies" | "humans"> | null,
  connected?: readonly Pick<PlayerInfo, "index">[],
): AliveCount {
  if (zombie) {
    return {
      zombie: true,
      T: { alive: zombie.zombies, players: zombie.zombies },
      CT: { alive: zombie.humans, players: zombie.humans },
    };
  }
  const here = connected && new Set(connected.map((p) => p.index));
  const T: Side = { alive: 0, players: 0 };
  const CT: Side = { alive: 0, players: 0 };
  for (const [index, player] of Object.entries(players)) {
    if (here && !here.has(Number(index))) continue;
    const side = player.team === "T" ? T : player.team === "CT" ? CT : null;
    if (!side) continue;
    side.players++;
    if (!player.dead) side.alive++;
  }
  return { zombie: false, T, CT };
}

/** Past this many players a team's count joins its pips, which would take counting otherwise. */
export const PIPS_COUNTED = 8;
/** Past this many the pips draw thinner, so a full side stays beside its score. */
export const PIPS_THIN = 10;

/**
 * A team's pips beside its score (design/hud-scale-alive.html, look B): one a player, lit while alive and an outline
 * once dead, the living nearest the clock; the count beside them past PIPS_COUNTED players.
 */
export type Pips = { lit: number; out: number; count: number | null; thin: boolean };

export function pips(side: Side): Pips {
  const lit = Math.max(0, Math.min(side.alive, side.players));
  return {
    lit,
    out: Math.max(0, side.players - lit),
    count: side.players > PIPS_COUNTED ? lit : null,
    thin: side.players > PIPS_THIN,
  };
}
