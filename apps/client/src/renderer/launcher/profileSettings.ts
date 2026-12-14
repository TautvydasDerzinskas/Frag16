// A profile's settings window on Who's playing? (the play page's setup window, with Done): what it shows, and keeps
// until Done. A new profile opens in it as soon as it's made, as the play page opens one, so the player sets up its
// spray, crosshair, mouse and graphics before it plays.
import type { ProfileBook } from "../../../../web/lib/game/setup/profileBook";
import { draftPassword, type ProfileDraft } from "../../../../web/lib/game/setup/profileDraft";
import type { PlayerProfile } from "../../../../web/lib/game/setup/profiles";
import type { PlaySetup } from "../../../../web/lib/game/setup/setup";

/** A profile's settings window, with what it changed so far. */
export type Settings = { id: string; setup: PlaySetup; picture: string | null };

/** The settings window for the profile `id`, as the profile is kept; undefined when it's gone. */
export function openSettings(book: Pick<ProfileBook, "open">, id: string): Settings | undefined {
  const open = book.open(id);
  return open && { id, setup: open.setup, picture: open.picture };
}

/**
 * Makes the profile the editor drafted, with `copyFrom`'s settings and spray when the draft asks to copy them, and
 * opens its settings window. Undefined when it couldn't be kept (the most profiles, or a full storage).
 */
export function makeProfile(
  book: Pick<ProfileBook, "add" | "open">,
  draft: ProfileDraft,
  copyFrom: PlayerProfile | undefined,
): Settings | undefined {
  const source = draft.copy && copyFrom ? book.open(copyFrom.id) : undefined;
  const made = book.add({
    name: draft.name.trim(),
    avatar: draft.avatar,
    password: draftPassword(draft),
    setup: source?.setup,
    picture: source?.setup.spray.kind === "picture" ? source.picture : null,
  });
  return made && openSettings(book, made.id);
}
