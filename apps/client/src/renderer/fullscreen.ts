// The game page opens in full screen: Play, on the launcher, was the player's click. A page may go full screen only
// from a click or a key of its own, so the game page borrows one from the preload (ClientApi game.allowFullscreen)
// and then enters the game's own full screen, Esc kept for the game as in the browser (lib/game/fullscreen). Leaving
// the game page for the launcher ends full screen with it, so the launcher is back in its window.
import type { Fullscreen } from "@/lib/game/fullscreen";
import type { ClientApi } from "../shared/api";

export async function openInFullscreen(
  game: Pick<ClientApi["game"], "allowFullscreen">,
  fullscreen: Pick<Fullscreen, "enter">,
): Promise<void> {
  // Without the loan the page still asks: refused, the game plays in the window, its full screen button in the corner.
  await game.allowFullscreen().catch(() => {});
  await fullscreen.enter();
}
