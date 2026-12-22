"use client";

// The card that shows an admin how to open the command bar while dead or spectating (design/admin-hint.html, option C,
// naming both keys), in the corner money and ammunition leave. It stays as long as they watch (lib/game/match/adminHint).
import { showAdminHint } from "@/lib/game/match/adminHint";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { ShieldIcon } from "./icons";
import css from "./AdminHint.module.scss";

type AdminHintProps = {
  store: MatchStore;
  me: number | null;
  /** The command bar is open, which hides the hint. */
  barOpen: boolean;
  /** Opens the command bar, for a click while the mouse is free. */
  onOpen: () => void;
};

export function AdminHint({ store, me, barOpen, onOpen }: AdminHintProps) {
  const show = useMatch(store, (s) => showAdminHint(s, me, barOpen));
  if (!show) return null;
  return (
    <button type="button" className={css.hint} onClick={onOpen} aria-keyshortcuts="` F2">
      <ShieldIcon />
      <span className={css.words}>
        <b>
          <span className={css.keys}>
            <kbd>~</kbd> <i>or</i> <kbd>F2</kbd>
          </span>{" "}
          Admin menu
        </b>{" "}
        <small>Players, maps and votes</small>
      </span>
    </button>
  );
}
