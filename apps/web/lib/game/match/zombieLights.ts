// Zombie Plague's maps are dark (zombieplague.cfg's zp_lighting "d"), and the engine's dynamic lights are what light
// them: a human's flare (zp50_grenade_flare sends TE_DLIGHT every 2 s) and the players' flashlights. The Performance
// profile turns dynamic lights off (r_dynamic 0, setup/graphics.ts) to spare the CPU what muzzle flashes cost, and with
// them off the renderer never re-lights the walls and floor around a light, so a flare lights nothing but itself. On a
// Zombie Plague server they come back on, whatever the setting.
import type { MatchStore } from "./store";

export const ZOMBIE_LIGHTS = "r_dynamic 1";

/**
 * Runs ZOMBIE_LIGHTS once, when the store first holds Zombie Plague's bridge state: the server runs Zombie Plague.
 * Returns a function that stops watching.
 */
export function keepZombieLights(
  store: Pick<MatchStore, "get" | "subscribe">,
  command: (text: string) => void,
): () => void {
  const lit = () => {
    if (store.get().zombie === null) return false;
    command(ZOMBIE_LIGHTS);
    return true;
  };
  if (lit()) return () => {};
  const stop = store.subscribe(() => {
    if (lit()) stop();
  });
  return stop;
}
