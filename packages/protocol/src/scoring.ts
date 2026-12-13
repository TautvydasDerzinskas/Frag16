/** Per-round counters the worker adds to player and clan totals. */
export type StatDelta = {
  rounds: number;
  wins: number;
  kills: number;
  deaths: number;
  headshots: number;
  damage: number;
  plants: number;
  defuses: number;
  points: number;
};

/**
 * Placeholder points formula until the rating model is decided (open question in index-todo).
 * Kill 2, headshot bonus 1, round win 1, bomb plant 2, defuse 3.
 */
export const POINTS = { kill: 2, headshot: 1, win: 1, plant: 2, defuse: 3 } as const;

export function pointsFor(d: Omit<StatDelta, "points" | "rounds" | "deaths" | "damage">): number {
  return (
    d.kills * POINTS.kill +
    d.headshots * POINTS.headshot +
    d.wins * POINTS.win +
    d.plants * POINTS.plant +
    d.defuses * POINTS.defuse
  );
}

export const emptyDelta = (): StatDelta => ({
  rounds: 0,
  wins: 0,
  kills: 0,
  deaths: 0,
  headshots: 0,
  damage: 0,
  plants: 0,
  defuses: 0,
  points: 0,
});
