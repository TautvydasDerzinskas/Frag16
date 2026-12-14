// The words of the launcher's version check (Updates.tsx): the top bar's version, the card's lines, each note's kind.
import type { NoteKind } from "@frag16/protocol/releases";
import type { ClientUpdates } from "../../shared/updates";

/** Each note's kind, as What's new labels it. */
export const KIND_LABEL: Record<NoteKind, string> = {
  breaking: "Changed",
  feature: "New",
  fix: "Fixed",
  performance: "Faster",
  revert: "Undone",
};

/** The top bar's version: lit amber while an update is out. */
export function versionLabel(view: ClientUpdates): { text: string; lit: boolean } {
  switch (view.status) {
    case "available":
      return { text: `${view.latest} is out`, lit: true };
    case "current":
      return { text: `${view.running} · Up to date`, lit: false };
    case "checking":
      return { text: `${view.running} · Checking`, lit: false };
    case "unreachable":
      return { text: `${view.running} · Couldn't check`, lit: false };
    case "development":
      return { text: "Local build", lit: false };
  }
}

/** Under the card's title: the version this app runs, and how far behind it is. */
export const youHave = (view: ClientUpdates): string =>
  `You have ${view.running}${view.behind > 1 ? `, ${view.behind} releases behind` : ""}.`;

const STEPS: Readonly<Record<string, string>> = {
  macOS: "Open it, then drag Frag16 to Applications, over this one.",
  Windows: "Run it: it installs over this one.",
  Linux: "Put it in place of this AppImage, and make it executable.",
};

/** How to install the download on `system`, or, with no installer for this system, where to find one. */
export const installStep = (system: string | null): string =>
  (system && STEPS[system]) || "Its page has the installers: pick yours and install it over this one.";

/** When GitHub last answered, as "just now", "5 minutes ago", "3 hours ago" or "2 days ago". */
export function checkedAgo(checkedAt: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - checkedAt) / 60_000);
  if (minutes < 1) return "just now";
  const [count, unit] =
    minutes < 60
      ? [minutes, "minute"]
      : minutes < 48 * 60
        ? [Math.floor(minutes / 60), "hour"]
        : [Math.floor(minutes / 1440), "day"];
  return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A release's date on this computer, as "15 Dec 2026". */
export function releaseDate(ms: number): string {
  const date = new Date(ms);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}
