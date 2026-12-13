// The play setup's windows are native modal <dialog>s: the page behind is inert and focus stays inside while one is
// open, and a second one (the profile editor) opens over the first.
import { type RefObject, useEffect } from "react";

/** Opens `dialog` as a modal when it mounts, and focuses `focus` in it. */
export function useModal(dialog: RefObject<HTMLDialogElement | null>, focus: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const d = dialog.current;
    if (!d || d.open) return;
    d.showModal();
    focus.current?.focus();
  }, [dialog, focus]);
}

/**
 * For a window only its own buttons close: browsers close a modal dialog on a second Esc whatever its cancel event
 * says, so it comes straight back, unless `done` (it was left on purpose) or React has taken it off the page.
 */
export function reopen(dialog: HTMLDialogElement | null, done: boolean): void {
  if (!done && dialog?.isConnected && !dialog.open) dialog.showModal();
}
