// The Esc menu (design/pause-menu.html, C): the game under glass, a big Resume and the rest as tiles. What it offers
// in each client and moment, the line under it, and how keys move through it. Pure, so every case is unit tested;
// components/game/GameMenu.tsx draws it.
import { SPEC } from "./engine/spectator";
import { clockText } from "./match/clock";
import type { MatchState } from "./match/state";

/** An item of the menu, in the order it shows: Resume first and large, the rest as tiles. */
export type MenuItem = "resume" | "fullscreen" | "exitFullscreen" | "picture" | "admin" | "invite" | "leave" | "quit";

export type MenuContext = {
  /**
   * Whether the page is full screen now; null where there's no full screen to switch: the browser has none for pages
   * (Safari on iPhone), or the desktop app keeps the game full screen.
   */
  fullscreen: boolean | null;
  /** The game is running, so brightness and gamma can change under the menu (the Picture panel). */
  picture: boolean;
  /** The player is an admin on a server with Frag16 Server's admins: the admin command bar is theirs. */
  admin: boolean;
  /** The client has a link to the server to copy. */
  invite: boolean;
  /** The client can quit: the desktop app. */
  quit: boolean;
};

/** The menu's items for a client and moment. */
export function menuItems(ctx: MenuContext): MenuItem[] {
  const items: MenuItem[] = ["resume"];
  if (ctx.fullscreen !== null) items.push(ctx.fullscreen ? "exitFullscreen" : "fullscreen");
  if (ctx.picture) items.push("picture");
  if (ctx.admin) items.push("admin");
  if (ctx.invite) items.push("invite");
  items.push("leave");
  if (ctx.quit) items.push("quit");
  return items;
}

/**
 * How full screen ended when the player didn't ask through us: `browser` where the browser keeps Esc for itself
 * (Firefox, Safari), so a press of it ended full screen; `held` where the page keeps Esc, so holding it down, or the
 * browser's own controls, did.
 */
export type LeftBy = "browser" | "held";

export const leftBy = (locked: boolean): LeftBy => (locked ? "held" : "browser");

/**
 * The line under the menu: `browserTookEsc` says this browser takes Esc out of full screen and where it doesn't;
 * `heldEsc` says holding Esc leaves full screen and a press opens the menu; `holdToLeave`, in full screen, says how to
 * leave it. Null for none.
 */
export type MenuNote = "browserTookEsc" | "heldEsc" | "holdToLeave" | null;

export function menuNote(now: { fullscreen: boolean; locksEsc: boolean; left: LeftBy | null }): MenuNote {
  if (now.fullscreen) return now.locksEsc ? "holdToLeave" : null;
  if (now.left === "browser") return "browserTookEsc";
  if (now.left === "held") return "heldEsc";
  return null;
}

/**
 * Where focus goes among the menu's `count` buttons for a key, from the one at `at` (-1 for none): the arrows step
 * through them in order, Home and End jump to the ends, and Tab goes round, so focus never leaves the menu for the
 * game under it. Null for a key that doesn't move focus.
 */
export function menuFocus(key: string, shift: boolean, at: number, count: number): number | null {
  if (count === 0) return null;
  const next = () => (at + 1) % count;
  const back = () => (at <= 0 ? count - 1 : at - 1);
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return next();
    case "ArrowUp":
    case "ArrowLeft":
      return back();
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "Tab":
      return shift ? back() : next();
    default:
      return null;
  }
}

/**
 * Where focus goes among the Picture panel's `count` controls (two sliders, then Back) for a key, from the one at `at`.
 * Up, Down and Tab move; Left, Right, Home, End and the Page keys are the slider's own, so they return null and reach
 * it. Unlike the tiles, the horizontal arrows never leave a slider.
 */
export function pictureFocus(key: string, shift: boolean, at: number, count: number): number | null {
  if (count === 0) return null;
  const next = () => (at + 1) % count;
  const back = () => (at <= 0 ? count - 1 : at - 1);
  switch (key) {
    case "ArrowDown":
      return next();
    case "ArrowUp":
      return back();
    case "Tab":
      return shift ? back() : next();
    default:
      return null;
  }
}

/** What Esc does: with the Picture panel open it goes back to the tiles; otherwise it opens or closes the menu. */
export const escapeIn = (panelOpen: boolean): "back" | "toggle" => (panelOpen ? "back" : "toggle");

/** The live line above the menu: the match goes on under it. */
export type MatchLine = {
  /** The round clock, or BOMB; null before the game sends one. */
  clock: string | null;
  /** The two sides' names and scores: T and CT, or Zombie Plague's zombies and humans. */
  sides: readonly [{ name: string; score: number }, { name: string; score: number }];
  /** Our health while we play; null while dead or watching. */
  health: number | null;
};

export function matchLine(state: Pick<MatchState, "hud" | "teams" | "spectator" | "zombie">, now: number): MatchLine {
  const [t, ct] = state.zombie ? ["Zombies", "Humans"] : ["T", "CT"];
  return {
    clock: clockText(state.hud, now),
    sides: [
      { name: t, score: state.teams.T },
      { name: ct, score: state.teams.CT },
    ],
    health: state.spectator.mode === SPEC.none && state.hud.health > 0 ? state.hud.health : null,
  };
}
