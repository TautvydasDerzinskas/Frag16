// The weapon in the player's hands: whether it shows, which hand holds it, and how much it bobs as they run. Taste, not
// speed against looks, so a graphics preset leaves them as they are. Each is one of the game's own settings, set at
// every join. Pure, so it is unit tested.
import { z } from "zod";
import { type Range, snap, stepped } from "./picture";

/** cs16-client's `cl_bob` when the slider is at 100%: how far the weapon and the view sway with running speed. */
export const GAME_BOB = 0.01;

/**
 * How much the weapon bobs, as a share of the game's own: 0 holds it still. The amount is `cl_bob`; `cl_bobcycle` is
 * only how long one bob takes, and cs16-client divides by it, so 0 there would break the view.
 */
export const BOB: Range = { min: 0, max: 2, step: 0.25, start: 1 };

export const Hands = z.object({
  /** r_drawviewmodel: the weapon in the player's hands shows. */
  show: z.boolean(),
  /** cl_righthand: the right hand holds it; the left otherwise. */
  right: z.boolean(),
  bob: stepped(BOB),
});
export type Hands = z.infer<typeof Hands>;

export const DEFAULT_HANDS: Hands = { show: true, right: true, bob: BOB.start };

const flag = (on: boolean) => (on ? "1" : "0");

/** How the slider shows the bob: Off, or a share of the game's own. */
export const showBob = (value: number) => {
  const share = snap(BOB, value);
  return share === 0 ? "Off" : `${Math.round(share * 100)}%`;
};

export function handsCommands(h: Hands): string[] {
  return [
    `r_drawviewmodel ${flag(h.show)}`,
    `cl_righthand ${flag(h.right)}`,
    `cl_bob ${Number((GAME_BOB * snap(BOB, h.bob)).toFixed(6))}`,
  ];
}
