import { describe, expect, it } from "vitest";
import { SPEC } from "../engine/spectator";
import type { TeamName } from "./messages";
import { CAMERA_RETRY_MS, CAMERA_TRIES, type CameraPlan, idleCamera, steerCamera } from "./camera";
import type { MatchState, Player } from "./state";

const ME = 5;
const NAMES: Record<number, string> = { 3: "Ghost", 5: "Rook", 7: "Moss", 8: "Viper", 9: "Koala" };
const nameOf = (index: number) => NAMES[index];

const player = (team: TeamName, dead = false): Player => ({ team, frags: 0, deaths: 0, dead, bomb: false, vip: false });

/** Us and two teammates (3, 7) on T, two enemies (8, 9) on CT; `dead` lists who has fallen. */
function world(
  mode: number,
  target: number,
  dead: number[] = [],
  myTeam: TeamName = "T",
): Pick<MatchState, "spectator" | "players"> {
  const teams: Record<number, TeamName> = { 3: "T", [ME]: myTeam, 7: "T", 8: "CT", 9: "CT" };
  const players = Object.fromEntries(Object.entries(teams).map(([i, t]) => [i, player(t, dead.includes(Number(i)))]));
  return { spectator: { mode, target, health: {}, war3: {} }, players };
}

/** Runs the camera through moments in turn, collecting the commands it sends. */
function run(moments: [Pick<MatchState, "spectator" | "players">, number][], start: CameraPlan = idleCamera()) {
  let plan = start;
  const commands: (string | undefined)[] = [];
  for (const [w, now] of moments) {
    const step = steerCamera(plan, w, ME, nameOf, now);
    plan = step.plan;
    commands.push(step.command);
  }
  return { plan, commands };
}

describe("the dead player's camera", () => {
  it("tells the server, once a life, to start the next death in first person", () => {
    const alive = world(SPEC.none, 0);
    expect(
      run([
        [alive, 0],
        [alive, 100],
        [alive, 5_000],
      ]).commands,
    ).toEqual(["spec_mode 4", undefined, undefined]);
    // After a death, the next life tells it again (watching sets the server's last mode).
    const dead = world(SPEC.inEye, 3, [ME]);
    expect(
      run([
        [alive, 0],
        [dead, 100],
        [alive, 200],
      ]).commands,
    ).toEqual(["spec_mode 4", undefined, "spec_mode 4"]);
  });

  it("leaves the camera alone when the server already watches a living teammate in first person", () => {
    const { plan, commands } = run([
      [world(SPEC.none, 0), 0],
      [world(SPEC.inEye, 3, [ME]), 100],
      [world(SPEC.inEye, 3, [ME]), 200],
    ]);
    expect(commands.slice(1)).toEqual([undefined, undefined]);
    expect(plan.want).toBeNull();
  });

  it("asks for first person when the death starts in another view", () => {
    const { commands } = run([
      [world(SPEC.none, 0), 0],
      [world(SPEC.roaming, 0, [ME]), 100],
      [world(SPEC.inEye, 7, [ME]), 300],
    ]);
    expect(commands.slice(1)).toEqual(["spec_mode 4", undefined]);
  });

  it("moves to a teammate when a server that shows anyone starts on an enemy, asking again if ignored, then gives up", () => {
    const enemy = world(SPEC.inEye, 8, [ME]);
    const moments: [ReturnType<typeof world>, number][] = [
      [world(SPEC.none, 0), 0],
      [enemy, 100],
      [enemy, 200],
      [enemy, 100 + CAMERA_RETRY_MS],
    ];
    expect(run(moments).commands.slice(1)).toEqual(['cmd follow "Ghost"', undefined, 'cmd follow "Ghost"']);
    for (let i = 0; i < CAMERA_TRIES + 2; i++) moments.push([enemy, 100 + (i + 2) * CAMERA_RETRY_MS]);
    const { commands, plan } = run(moments);
    expect(commands.filter(Boolean).length).toBe(1 + CAMERA_TRIES);
    expect(plan.want).toBeNull();
    // Settled on a teammate, it stops.
    expect(
      run([
        [world(SPEC.none, 0), 0],
        [enemy, 100],
        [world(SPEC.inEye, 3, [ME]), 400],
        [world(SPEC.inEye, 3, [ME]), 2_000],
      ]).commands.slice(2),
    ).toEqual([undefined, undefined]);
  });

  it("waits for the server to leave a fallen teammate, then moves to a living one if it picked an enemy", () => {
    const watching = run([
      [world(SPEC.none, 0), 0],
      [world(SPEC.inEye, 3, [ME]), 100],
    ]).plan;
    const { commands } = run(
      [
        [world(SPEC.inEye, 3, [ME, 3]), 1_000], // Ghost falls: the server keeps him in view for two seconds
        [world(SPEC.inEye, 3, [ME, 3]), 2_000],
        [world(SPEC.inEye, 9, [ME, 3]), 3_000], // and moves on to an enemy
      ],
      watching,
    );
    expect(commands).toEqual([undefined, undefined, 'cmd follow "Moss"']);
  });

  it("flies free once the last teammate falls, after the server leaves him", () => {
    const watching = run([
      [world(SPEC.none, 0), 0],
      [world(SPEC.inEye, 7, [ME, 3]), 100],
    ]).plan;
    const { commands, plan } = run(
      [
        [world(SPEC.inEye, 7, [ME, 3, 7]), 1_000],
        [world(SPEC.inEye, 8, [ME, 3, 7]), 3_000], // a server that shows anyone moves on to an enemy
        [world(SPEC.roaming, 0, [ME, 3, 7]), 3_200],
      ],
      watching,
    );
    expect(commands).toEqual([undefined, "spec_mode 3", undefined]);
    expect(plan.want).toBeNull();
  });

  it("asks nothing of a server that shows only the team, which frees the camera by itself", () => {
    const watching = run([
      [world(SPEC.none, 0), 0],
      [world(SPEC.inEye, 7, [ME, 3]), 100],
    ]).plan;
    const { commands } = run(
      [
        [world(SPEC.inEye, 7, [ME, 3, 7]), 1_000],
        [world(SPEC.roaming, 0, [ME, 3, 7]), 3_000],
      ],
      watching,
    );
    expect(commands).toEqual([undefined, undefined]);
  });

  it("frees the camera at once when the last of the team dies watching an enemy", () => {
    const { commands } = run([
      [world(SPEC.none, 0, [3, 7]), 0],
      [world(SPEC.inEye, 9, [ME, 3, 7]), 100],
    ]);
    expect(commands.slice(1)).toEqual(["spec_mode 3"]);
  });

  it("leaves the player's own choice of view alone", () => {
    const watching = run([
      [world(SPEC.none, 0), 0],
      [world(SPEC.inEye, 3, [ME]), 100],
    ]).plan;
    // Space: from first person to the free camera, and on to the map, with teammates still alive.
    const { commands } = run(
      [
        [world(SPEC.roaming, 0, [ME]), 1_000],
        [world(SPEC.mapFree, 0, [ME]), 2_000],
        [world(SPEC.chaseFree, 8, [ME]), 3_000],
      ],
      watching,
    );
    expect(commands).toEqual([undefined, undefined, undefined]);
  });

  it("steers neither spectators nor players picking a team, and starts afresh when they join one", () => {
    expect(
      run([
        [world(SPEC.roaming, 0, [], "SPECTATOR"), 0],
        [world(SPEC.inEye, 8, [], "UNASSIGNED"), 100],
      ]).commands,
    ).toEqual([undefined, undefined]);
    // Joining a team mid-round, dead until the next: watched like any death.
    expect(
      run([
        [world(SPEC.roaming, 0, [], "UNASSIGNED"), 0],
        [world(SPEC.roaming, 0, [ME]), 100],
      ]).commands,
    ).toEqual([undefined, "spec_mode 4"]);
  });

  it("won't follow a name the console can't quote", () => {
    const quoted = (index: number) => (index === 3 ? 'Gh"ost' : NAMES[index]);
    const step = steerCamera(run([[world(SPEC.none, 0), 0]]).plan, world(SPEC.inEye, 8, [ME, 7]), ME, quoted, 100);
    expect(step.command).toBeUndefined();
    expect(step.plan.want).toBeNull();
  });
});
