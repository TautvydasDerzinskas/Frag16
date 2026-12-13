// What the label at the bottom shows a dead player or a spectator (design/hud-bomb-death.html, option A), in place of
// the game's spectator bars: whom the camera follows and their health, or that it flies free. Pure, so it is tested.
import { SPEC } from "../engine/spectator";
import type { TeamName } from "./messages";
import type { MatchState } from "./state";

export type Watching =
  | { kind: "player"; name: string; team: TeamName | undefined; health: number | null }
  | { kind: "free" };

/** Modes whose camera follows a player; the free camera and the free map overview don't. */
const FOLLOWS: ReadonlySet<number> = new Set([SPEC.chaseLocked, SPEC.chaseFree, SPEC.inEye, SPEC.mapChase]);

/** The label for the camera now, or null when there is none to show (playing, or picking a team). */
export function watching(
  state: Pick<MatchState, "spectator" | "players">,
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
  return {
    kind: "player",
    name: nameOf(target) ?? "",
    team: player?.team,
    health: player?.dead ? 0 : (health[target] ?? null),
  };
}
