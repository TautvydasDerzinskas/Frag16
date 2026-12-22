// When an admin is shown how to open the command bar (design/admin-hint.html, option C): the whole time they are dead
// or spectating, on servers with Frag16 Server's admin plugin, except while the bar is open. Pure, so it is unit tested.
import { playing, type MatchState } from "./state";
import { onSpectatorCamera } from "./watching";

/** Whether to show the hint now: to moderators, admins and owners who watch, while the command bar is closed. */
export function showAdminHint(state: MatchState, me: number | null, barOpen: boolean): boolean {
  if (barOpen || state.admin === null || state.admin.role === "none") return false;
  return onSpectatorCamera(state, me) && !playing(state, me);
}
