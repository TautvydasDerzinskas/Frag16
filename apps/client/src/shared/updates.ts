// The game client's version check, as the launcher shows it (design/client-updates.html, option A). Every Frag16
// release builds a new client, but one that changes only Frag16 Server or the site has nothing for players, so only
// releases that change the game count as an update, and What's new shows only their notes about the game. Pure: the
// main process asks GitHub and keeps the answer (main/updates.ts); the launcher shows this (renderer/launcher/Updates.tsx).
import {
  compareVersions,
  downloadFor,
  type Installers,
  type Release,
  type ReleaseNote,
  releaseVersion,
} from "@frag16/protocol/releases";

/** Note scopes that change the game client: its own, the game screen and its content, the shared contracts, the look. */
export const GAME_SCOPES: readonly string[] = ["client", "game", "web", "content", "protocol", "theme", "maps"];

/** Whether a note changes the game client. One without a scope can't say, so it counts rather than be missed. */
export const forGame = (note: ReleaseNote): boolean => note.scope === null || GAME_SCOPES.includes(note.scope);

/** The releases that change the game, each with only its notes about the game, in the order given. */
export const gameReleases = (releases: readonly Release[]): Release[] =>
  releases.flatMap((release) => {
    const notes = release.notes.filter(forGame);
    return notes.length ? [{ ...release, notes }] : [];
  });

/** The game client's installers on every release (package.json's artifactName), by system. */
export const INSTALLERS: Installers = {
  "darwin-arm64": { name: "frag16-client-macos-arm64.dmg", system: "macOS" },
  "win32-x64": { name: "frag16-client-windows-x64.exe", system: "Windows" },
  "linux-x64": { name: "frag16-client-linux-x64.AppImage", system: "Linux" },
};

/**
 * - development: a local build, with no version to compare; it never asks.
 * - checking: asking GitHub, with nothing newer known yet.
 * - unreachable: no answer from GitHub (offline, or a limit reached), and nothing newer known.
 * - current: nothing newer changes the game.
 * - available: a newer release changes the game.
 */
export type UpdateStatus = "development" | "checking" | "unreachable" | "current" | "available";

export type ClientUpdates = {
  /** This app's version, as it reports it ("0.24.0", or "0.0.0" for a local build). */
  running: string;
  status: UpdateStatus;
  /** The version a download gets: the newest release, while an update is available; otherwise null. */
  latest: string | null;
  /** How many newer releases change the game. */
  behind: number;
  /** When GitHub last answered, in milliseconds. */
  checkedAt: number | null;
  /**
   * Where to get the update: this system's installer, named `file`, or the release's page when there's none for this
   * system (`system` null, as on an Intel Mac). Null while no update is available.
   */
  download: { url: string; file: string | null; system: string | null } | null;
  /** What's new: the releases that change the game, newest first, and whether this app runs each already. */
  releases: { release: Release; installed: boolean }[];
};

/**
 * What the launcher shows, from what the main process knows: `releases` as GitHub last listed them, newest first.
 * A failed check doesn't hide an update an earlier answer found: a release that's out stays out.
 */
export function clientUpdates(at: {
  running: string;
  releases: readonly Release[];
  checkedAt: number | null;
  checking: boolean;
  failed: boolean;
  platform: string;
  arch: string;
}): ClientUpdates {
  const own = releaseVersion(at.running);
  const game = gameReleases(at.releases);
  const ahead = own ? game.filter((release) => compareVersions(release.version, own) > 0) : [];
  const newest = at.releases[0];
  const status: UpdateStatus = !own
    ? "development"
    : ahead.length && newest
      ? "available"
      : at.checking
        ? "checking"
        : at.failed || at.checkedAt === null
          ? "unreachable"
          : "current";
  const installer = INSTALLERS[`${at.platform}-${at.arch}`];
  const download = status === "available" && newest ? downloadFor(newest, at.platform, at.arch, INSTALLERS) : null;
  return {
    running: at.running,
    status,
    latest: status === "available" && newest ? newest.version : null,
    behind: ahead.length,
    checkedAt: at.checkedAt,
    download: download && { ...download, file: download.system && installer ? installer.name : null },
    releases: game.map((release) => ({
      release,
      installed: own !== null && compareVersions(release.version, own) <= 0,
    })),
  };
}
