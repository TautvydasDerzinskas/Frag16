// Quick grenade switching. The game's fast switch (hud_fastswitch) brings out a slot's weapon in one key press only
// when the slot holds one weapon; with two or more grenades, 4 opens the weapon list instead. Ours brings out a
// grenade at once, and each further press moves on to the next one carried. Pure, so the order is tested.
import type { MatchState } from "./state";

/** The grenades in the game's own order in slot 4, by weapon id (CSW_*). */
export const GRENADES = [
  { id: 4, command: "weapon_hegrenade" },
  { id: 25, command: "weapon_flashbang" },
  { id: 9, command: "weapon_smokegrenade" },
] as const;

/** The grenades carried, in slot order: a grenade is carried while its ammo lasts. */
export function grenadesCarried(state: Pick<MatchState, "ammo">): number[] {
  const { byWeapon, count } = state.ammo;
  return GRENADES.filter(({ id }) => byWeapon[id] !== undefined && (count[byWeapon[id]!] ?? 0) > 0).map(({ id }) => id);
}

/**
 * The command for the grenade key: the grenade after the one in hand, round to the first, or the first carried when
 * holding something else. Null when none is carried (or the player is dead), so the key goes on to the game.
 */
export function grenadeCommand(state: Pick<MatchState, "ammo" | "hud">, alive: boolean): string | null {
  const carried = alive ? grenadesCarried(state) : [];
  if (carried.length === 0) return null;
  const next = carried[(carried.indexOf(state.hud.weapon) + 1) % carried.length]!;
  return GRENADES.find((g) => g.id === next)!.command;
}
