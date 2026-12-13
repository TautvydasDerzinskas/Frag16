// Steers a dead player's camera: first person on a teammate while any teammate is alive, the free camera once none
// is. The server owns the camera, so this asks it with the game's spectator commands, at the moments that call for
// it (a death, the watched teammate falling, the last one falling), then leaves the camera to the player's own keys:
// Space for the next view, a click for the next player. Pure, so every case is tested without a game.
//
// The server's rules this works around (ReGameDLL, observer.cpp): it keeps the camera on a fallen player for two
// seconds before moving on; under "Dead players watch: own team" it turns a request for the free camera into the map
// overview while a teammate is in view; and under "Anyone" it may move on to an enemy.
import { SPEC } from "../engine/spectator";
import type { MatchState } from "./state";

/** How long to wait for the server to act on a request before asking again (it ignores some sent too soon). */
export const CAMERA_RETRY_MS = 700;
/** Requests sent for one goal before giving up on it. */
export const CAMERA_TRIES = 4;

export type CameraPlan = {
  /** The camera as last seen. */
  mode: number;
  target: number;
  /** Whether the player watched last time was a living teammate. */
  watchedTeammate: boolean;
  /** Living teammates last time. */
  teammates: number;
  /** Whether the server already knows to start the next death in first person. */
  armed: boolean;
  /**
   * What to bring the camera to: first person on a teammate (`eye`, on dying), any view on a teammate (`teammate`,
   * after the one watched fell) or the free camera (`free`); null when there is nothing to do.
   */
  want: "eye" | "teammate" | "free" | null;
  /** The last request for `want`, when it was sent and how many times. */
  sent: string;
  sentAt: number;
  tries: number;
};

export const idleCamera = (): CameraPlan => ({
  mode: SPEC.none,
  target: 0,
  watchedTeammate: false,
  teammates: 0,
  armed: false,
  want: null,
  sent: "",
  sentAt: 0,
  tries: 0,
});

/** Modes whose camera follows a player; the free camera and the free map overview don't. */
const FOLLOWS: ReadonlySet<number> = new Set([SPEC.chaseLocked, SPEC.chaseFree, SPEC.inEye, SPEC.mapChase]);

type World = Pick<MatchState, "spectator" | "players">;
export type CameraStep = { plan: CameraPlan; command?: string };

/** The next step for the camera: the plan to keep, and a console command to run if one is due. */
export function steerCamera(
  plan: CameraPlan,
  world: World,
  me: number | null,
  nameOf: (index: number) => string | undefined,
  now: number,
): CameraStep {
  const { mode, target } = world.spectator;
  const team = me === null ? undefined : world.players[me]?.team;
  // Spectators and players picking a team watch as they like. Counted as playing, so joining a team starts afresh.
  if (team !== "T" && team !== "CT") return { plan: idleCamera() };

  const alive = Object.entries(world.players)
    .filter(([index, p]) => Number(index) !== me && p.team === team && !p.dead)
    .map(([index]) => Number(index))
    .sort((a, b) => a - b);
  const isAlive = (index: number) => alive.includes(index);
  const isTeammate = (index: number) => index > 0 && world.players[index]?.team === team;
  const seen = { mode, target, watchedTeammate: isAlive(target), teammates: alive.length };

  if (mode === SPEC.none) {
    // Playing. The server starts the next death's camera in the mode it last had, so tell it first person now.
    if (plan.armed && plan.mode === SPEC.none) return { plan: { ...plan, ...seen, want: null } };
    return {
      plan: { ...plan, ...seen, armed: true, want: null, sent: "", tries: 0 },
      command: `spec_mode ${SPEC.inEye}`,
    };
  }

  // A new goal starts its requests afresh.
  let { want, sent, tries } = plan;
  const aim = (next: CameraPlan["want"]) => {
    if (next !== want) [sent, tries] = ["", 0];
    want = next;
  };
  if (plan.mode === SPEC.none) aim(alive.length ? "eye" : "free");
  else if (plan.teammates > 0 && alive.length === 0) aim("free");
  else if (plan.watchedTeammate && plan.target === target && !isAlive(target) && alive.length > 0) aim("teammate");
  if ((want === "eye" || want === "teammate") && alive.length === 0) aim("free");

  let request: string | undefined;
  if (want === "free") {
    if (mode === SPEC.roaming) want = null;
    // Still on a fallen teammate: asked now, a server that shows only the team would open the map overview instead.
    else if (!isTeammate(target)) request = `spec_mode ${SPEC.roaming}`;
  } else if (want === "eye" && mode !== SPEC.inEye) {
    request = `spec_mode ${SPEC.inEye}`;
  } else if (want === "eye" || want === "teammate") {
    if (!FOLLOWS.has(mode) || isAlive(target)) want = null;
    // Still on a fallen teammate: the server moves on by itself, to another teammate if it shows only the team.
    else if (!isTeammate(target)) {
      const name = nameOf(alive[0]!);
      if (name && !name.includes('"')) request = `cmd follow "${name}"`;
      else want = null;
    }
  }

  const next: CameraPlan = { ...plan, ...seen, armed: false, want, sent, tries };
  if (want === null) return { plan: { ...next, sent: "", tries: 0 } };
  if (!request || (request === sent && now - plan.sentAt < CAMERA_RETRY_MS)) return { plan: next };
  const count = request === sent ? tries + 1 : 1;
  if (count > CAMERA_TRIES) return { plan: { ...next, want: null, sent: "", tries: 0 } };
  return { plan: { ...next, sent: request, sentAt: now, tries: count }, command: request };
}
