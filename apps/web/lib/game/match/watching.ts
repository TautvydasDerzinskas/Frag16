// What the label at the bottom shows a dead player or a spectator (design/hud-bomb-death.html, option A), in place of
// the game's spectator bars: whom the camera follows, their health and C4, or that it flies free.
import { SPEC } from "../engine/spectator";
import type { TeamName } from "./messages";
import type { Hud, MatchState } from "./state";
import type { ZombieWatched } from "./zombie";

export type Watching =
  | {
      kind: "player";
      name: string;
      team: TeamName | undefined;
      health: number | null;
      bomb: "carrying" | "in-zone" | null;
    }
  | { kind: "free" };

/** Zombie Plague's news of the player watched, where the server has its bridge. */
type ZombieNews = { zombie?: { watched: ZombieWatched } | null };

/** Modes whose camera follows a player; the free camera and the free map overview don't. */
const FOLLOWS: ReadonlySet<number> = new Set([SPEC.chaseLocked, SPEC.chaseFree, SPEC.inEye, SPEC.mapChase]);

/** Whether we watch through the game's spectator camera, dead or spectating, rather than play or pick a team. */
export function onSpectatorCamera(state: Pick<MatchState, "spectator" | "players">, me: number | null): boolean {
  if (state.spectator.mode === SPEC.none) return false;
  // Someone picking a team watches the map behind the team screen.
  const team = me === null ? undefined : state.players[me]?.team;
  return team !== undefined && team !== "UNASSIGNED";
}

/** The label for the camera now, or null when there is none to show (playing, or picking a team). */
export function watching(
  state: Pick<MatchState, "spectator" | "players"> & ZombieNews & { hud: Pick<Hud, "bomb"> },
  me: number | null,
  nameOf: (index: number) => string | undefined,
): Watching | null {
  const { mode, target, health } = state.spectator;
  if (me === null || !onSpectatorCamera(state, me)) return null;
  const team = state.players[me]?.team;
  if (!FOLLOWS.has(mode) || target === 0) return { kind: "free" };
  const player = state.players[target];
  // ScoreAttrib identifies the carrier even in chase mode. The first-person icon alone has no player
  // index and can still belong to the previous target. Never reveal an enemy from the roster alone.
  const icon = mode === SPEC.inEye ? state.hud.bomb : "none";
  const visible = team !== "CT" || icon === "carrying" || icon === "in-zone";
  const carrier =
    visible && !state.zombie && player?.team === "T" && !player.dead && player.bomb && state.hud.bomb !== "planted";
  // The game's own health message stops at 255; Zombie Plague's bridge sends the real one.
  const real = watchedZombie(state)?.health;
  return {
    kind: "player",
    name: nameOf(target) ?? "",
    team: player?.team,
    health: player?.dead ? 0 : (real ?? health[target] ?? null),
    bomb: carrier ? (icon === "in-zone" ? "in-zone" : "carrying") : null,
  };
}

/**
 * On Zombie Plague, the role, health and armour of the player the camera follows, as the bridge sends them, for the
 * same card as our own; null when it follows no one, or the bridge hasn't told us about that player yet.
 */
export function watchedZombie(state: Pick<MatchState, "spectator"> & ZombieNews): ZombieWatched | null {
  const { mode, target } = state.spectator;
  const watched = state.zombie?.watched;
  if (!watched || !FOLLOWS.has(mode) || target === 0 || watched.player !== target) return null;
  return watched.role === "none" ? null : watched;
}
