import type { Release, ReleaseNote } from "@frag16/protocol/releases";
import { describe, expect, it } from "vitest";
import { clientUpdates, forGame, gameReleases } from "./updates";

const REPO = "https://github.com/TautvydasDerzinskas/Frag16";

const note = (scope: string | null, text = `a change to ${scope ?? "something"}`): ReleaseNote => ({
  kind: "feature",
  scope,
  text,
  url: null,
});

const release = (version: string, notes: ReleaseNote[], files: string[] = []): Release => ({
  version,
  publishedAt: Date.UTC(2026, 11, 14),
  url: `${REPO}/releases/tag/v${version}`,
  title: null,
  notes,
  assets: files.map((name) => ({ name, url: `${REPO}/releases/download/v${version}/${name}` })),
});

const CLIENT_FILES = [
  "frag16-client-macos-arm64.dmg",
  "frag16-client-windows-x64.exe",
  "frag16-client-linux-x64.AppImage",
  "frag16-server-macos-arm64.dmg",
];

// Newest first, as GitHub lists them: 0.25.0 changes only Frag16 Server; 0.24.0 the game and the site.
const RELEASES = [
  release("0.25.0", [note("server")], CLIENT_FILES),
  release("0.24.0", [note("game", "An Esc menu under glass"), note("site")], CLIENT_FILES),
  release("0.23.0", [note("client")], CLIENT_FILES),
];

const at = (more: Partial<Parameters<typeof clientUpdates>[0]> = {}) =>
  clientUpdates({
    running: "0.23.0",
    releases: RELEASES,
    checkedAt: Date.UTC(2026, 11, 15),
    checking: false,
    failed: false,
    platform: "darwin",
    arch: "arm64",
    ...more,
  });

describe("which releases change the game", () => {
  it("counts the client, the game screen, its content, the shared contracts and the look", () => {
    for (const scope of ["client", "game", "web", "content", "protocol", "theme", "maps"])
      expect(forGame(note(scope)), scope).toBe(true);
  });

  it("leaves out Frag16 Server, its play page, the site and the web play service", () => {
    for (const scope of ["server", "outpost", "play", "site", "browser-client", "registry", "dev-bridge"])
      expect(forGame(note(scope)), scope).toBe(false);
  });

  it("counts a note without a scope, which can't say what it changed", () => {
    expect(forGame(note(null))).toBe(true);
  });

  it("keeps each game release with only its notes about the game", () => {
    expect(gameReleases(RELEASES).map((r) => [r.version, r.notes.map((n) => n.scope)])).toEqual([
      ["0.24.0", ["game"]],
      ["0.23.0", ["client"]],
    ]);
  });
});

describe("the launcher's version check", () => {
  it("offers the newest release while a newer one changes the game, with this system's installer", () => {
    const view = at();
    expect(view.status).toBe("available");
    // 0.25.0 changes only the server, but it's the newest build of the client, with 0.24.0's game changes in it.
    expect(view.latest).toBe("0.25.0");
    expect(view.behind).toBe(1);
    expect(view.download).toEqual({
      url: `${REPO}/releases/download/v0.25.0/frag16-client-macos-arm64.dmg`,
      file: "frag16-client-macos-arm64.dmg",
      system: "macOS",
    });
  });

  it("picks each system's own installer", () => {
    expect(at({ platform: "win32", arch: "x64" }).download?.file).toBe("frag16-client-windows-x64.exe");
    expect(at({ platform: "linux", arch: "x64" }).download?.file).toBe("frag16-client-linux-x64.AppImage");
  });

  it("sends a system with no installer of its own to the release's page", () => {
    expect(at({ platform: "darwin", arch: "x64" }).download).toEqual({
      url: `${REPO}/releases/tag/v0.25.0`,
      file: null,
      system: null,
    });
  });

  it("is up to date when newer releases change only Frag16 Server or the site", () => {
    const view = at({ running: "0.24.0" });
    expect(view.status).toBe("current");
    expect(view.latest).toBeNull();
    expect(view.behind).toBe(0);
    expect(view.download).toBeNull();
  });

  it("shows only the game's releases in What's new, and which this app has", () => {
    expect(at().releases.map(({ release: r, installed }) => [r.version, installed])).toEqual([
      ["0.24.0", false],
      ["0.23.0", true],
    ]);
  });

  it("counts every newer release that changes the game", () => {
    expect(at({ running: "0.22.0" }).behind).toBe(2);
  });

  it("says it's checking only until it knows of an update", () => {
    expect(at({ running: "0.24.0", checking: true }).status).toBe("checking");
    expect(at({ checking: true }).status).toBe("available");
  });

  it("couldn't check without an answer, but keeps an update an earlier answer found", () => {
    expect(at({ running: "0.24.0", failed: true }).status).toBe("unreachable");
    expect(at({ running: "0.24.0", releases: [], checkedAt: null }).status).toBe("unreachable");
    expect(at({ failed: true }).status).toBe("available");
  });

  it("never compares a local build, which has no version", () => {
    const view = at({ running: "0.0.0" });
    expect(view.status).toBe("development");
    expect(view.download).toBeNull();
    expect(view.releases.every((r) => !r.installed)).toBe(true);
  });
});
