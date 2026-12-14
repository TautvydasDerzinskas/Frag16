// What a game mode needs from the player's settings, whatever they chose, once the client sees the server runs it.
// - Zombie Plague's maps are dark (zombieplague.cfg's zp_lighting "d"), and the engine's dynamic lights are what light
//   them: a human's flare (zp50_grenade_flare sends TE_DLIGHT every 2 s) and the players' flashlights. The Performance
//   profile turns dynamic lights off (r_dynamic 0, setup/graphics.ts) to spare the CPU what muzzle flashes cost, and
//   with them off the renderer never re-lights the walls and floor around a light, so a flare lights nothing but itself.
// - One model per team (cl_minmodels 1) draws every player in their team's stock model, by their team. Zombie Plague's
//   zombies, nemesis and survivors would look like ordinary players, and War3FT's Chameleon and Mole, which dress a
//   player as the enemy, would show who they really are.
import type { MatchState } from "./state";
import type { MatchStore } from "./store";

type Mode = { on: (state: MatchState) => boolean; commands: readonly string[] };

export const MODE_SETTINGS = {
  /** Frag16 Server's bridge sends Zombie Plague's state (zombie.ts). */
  zombie: { on: (s) => s.zombie !== null, commands: ["r_dynamic 1", "cl_minmodels 0"] },
  /** War3FT's status line names the player's race (war3.ts). */
  war3: { on: (s) => s.war3 !== null, commands: ["cl_minmodels 0"] },
} as const satisfies Record<string, Mode>;

/**
 * Runs each mode's commands once, when the store first shows the server runs it. Returns a function that stops
 * watching; it stops by itself once every mode has had its commands.
 */
export function keepModeSettings(
  store: Pick<MatchStore, "get" | "subscribe">,
  command: (text: string) => void,
): () => void {
  const waiting = new Set<Mode>(Object.values(MODE_SETTINGS));
  const check = () => {
    for (const mode of waiting) {
      if (!mode.on(store.get())) continue;
      waiting.delete(mode);
      for (const text of mode.commands) command(text);
    }
    return waiting.size === 0;
  };
  if (check()) return () => {};
  const stop = store.subscribe(() => {
    if (check()) stop();
  });
  return stop;
}
