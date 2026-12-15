// What the label at the bottom shows a dead player or a spectator (design/hud-bomb-death.html, option A), in place of
// the game's spectator bars: whom the camera follows and their health, or that it flies free. Pure, so it is tested.
import { SPEC } from "../engine/spectator";
import type { TeamName } from "./messages";
import type { MatchState } from "./state";
import type { ZombieWatched } from "./zombie";

export type Watching =
  | { kind: "player"; name: string; team: TeamName | undefined; health: number | null }
  | { kind: "free" };

/** Zombie Plague's news of the player watched, where the server has its bridge. */
type ZombieNews = { zombie?: { watched: ZombieWatched } | null };

/** Modes whose camera follows a player; the free camera and the free map overview don't. */
const FOLLOWS: ReadonlySet<number> = new Set([SPEC.chaseLocked, SPEC.chaseFree, SPEC.inEye, SPEC.mapChase]);

/** The label for the camera now, or null when there is none to show (playing, or picking a team). */
export function watching(
  state: Pick<MatchState, "spectator" | "players"> & ZombieNews,
  me: number | null,
  nameOf: (index: number) => string | undefined,
): Watching | null {
  const { mode, target, health } = state.spectator;
  if (mode === SPEC.none) return null;
  // Someone picking a team watches the map behind the team screen.
  const team = me === null ? undefined : state.players[me]?.team;
  if (team === undefined || team === "UNASSIGNED") return null;
  if (!FOLLOWS.has(mode) || target === 0) return { kind: "free" };
  const player = state.players[target];
  // The game's own health message stops at 255; Zombie Plague's bridge sends the real one.
  const real = watchedZombie(state)?.health;
  return {
    kind: "player",
    name: nameOf(target) ?? "",
    team: player?.team,
    health: player?.dead ? 0 : (real ?? health[target] ?? null),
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
