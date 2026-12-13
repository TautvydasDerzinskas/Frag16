// What waiting out a full server shows (design/join-full-server.html, option A): the time waited, the window's words
// and the tab's title. Pure but for the title's document, which comes in from outside, so it is unit tested.
import type { Refusal } from "./session";

/** Time waited as a clock: "0:07", "3:12", "1:02:03". */
export function waitClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

/** The window's first words: why the join was turned down, and what Keep trying does about it. */
export function refusalNote(why: Refusal, slots: number | null): string {
  if (why === "busy")
    return "Too many players are joining the server at once. Keep trying, and you'll join as soon as they're in.";
  const taken = slots ? `All ${slots} slots are taken.` : "Every slot is taken.";
  return `${taken} Keep trying, and you'll join as soon as someone leaves.`;
}

/** The tab's title while waiting, and once in after a wait. */
export function waitTitle(base: string, state: "waiting" | "in"): string {
  return `${state === "waiting" ? "Waiting for a slot" : "In game"} · ${base}`;
}

export type TitleDocument = Pick<Document, "hidden" | "title" | "addEventListener" | "removeEventListener">;

/**
 * Shows `title` on the tab until the player looks at it, then `base` again: a long wait often happens in another tab.
 * Someone already looking needs no telling. Returns a clean-up that puts `base` back.
 */
export function titleUntilSeen(doc: TitleDocument, title: string, base: string): () => void {
  if (!doc.hidden) {
    doc.title = base;
    return () => {};
  }
  doc.title = title;
  const seen = () => {
    if (doc.hidden) return;
    doc.title = base;
    doc.removeEventListener("visibilitychange", seen);
  };
  doc.addEventListener("visibilitychange", seen);
  return () => {
    doc.removeEventListener("visibilitychange", seen);
    doc.title = base;
  };
}
