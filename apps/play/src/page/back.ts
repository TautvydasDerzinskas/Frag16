// Where the play page goes back to, and what it leaves there. Frag16 Server's list of servers opens the page with
// ?from=list, a server's own page without. A match that ends on its own (a kick, a server that stops answering) goes
// back there and leaves why in the tab's session storage, for that page's toast to say
// (apps/server/src/renderer/left-note.ts reads it).
import type { GameExit } from "@/components/game/GameScreen";

/** Where in the tab's session storage the play page leaves why the last match ended. */
export const LEFT_KEY = "frag16.play.left";

/** Why a match on `server` ended, in the game's words. */
export type LeftNote = { server: string; reason: string };

/**
 * The page the player came from, for the play page at servers/<id>/play/ and its query `search`: the list of servers,
 * three levels up, or the server's own page, one up. Relative, so it holds behind a reverse proxy under a sub-path.
 */
export function backTo(search: string): Pick<GameExit, "href" | "label"> {
  return new URLSearchParams(search).get("from") === "list"
    ? { href: "../../../", label: "Back to all servers" }
    : { href: "../", label: "Back to Frag16 Server" };
}

/** Leaves `note` for the page the tab goes back to. Without storage, or with it full, that page just doesn't say. */
export function leaveNote(storage: Pick<Storage, "setItem"> | null, note: LeftNote): void {
  try {
    storage?.setItem(LEFT_KEY, JSON.stringify(note));
  } catch {
    // Nothing to tell the player here: the page goes back either way.
  }
}

/**
 * The link the Esc menu's Copy invite link copies: the play page at `href`, without its query or hash. A friend who
 * opens it plays the same server, and goes back to its own page.
 */
export function inviteLink(href: string): string {
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  return url.href;
}
