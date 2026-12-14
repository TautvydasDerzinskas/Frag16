import assert from "node:assert/strict";
import { test } from "vitest";
import {
  checkForUpdate,
  compareVersions,
  downloadFor,
  FEED_LIMIT,
  firstSeen,
  markSeen,
  NEW_LIMIT,
  newestFirst,
  parseNote,
  parseRelease,
  parseVersion,
  type Release,
  releaseVersion,
  repositoryLink,
  whatsNew,
} from "./releases.ts";

const REPO = "https://github.com/TautvydasDerzinskas/Frag16";

const release = (version: string, more: Partial<Release> = {}): Release => ({
  version,
  publishedAt: Date.UTC(2026, 11, 13),
  url: `${REPO}/releases/tag/v${version}`,
  title: null,
  notes: [{ kind: "fix", scope: "play", text: "a fix", url: null }],
  assets: [],
  ...more,
});
const list = (...versions: string[]) => versions.map((version) => release(version));

test("versions are x.y.z, with or without a v", () => {
  assert.deepEqual(parseVersion("0.3.1"), [0, 3, 1]);
  assert.deepEqual(parseVersion("v1.20.300"), [1, 20, 300]);
  assert.deepEqual(parseVersion(" 2.0.0 "), [2, 0, 0]);
  for (const text of ["dev", "", "1.2", "1.2.3.4", "01.2.3", "1.2.3-beta.1", "1.2.x", "1234567.0.0"])
    assert.equal(parseVersion(text), null, text);
});

test("versions order by number, and what is not a version sorts first", () => {
  assert.ok(compareVersions("0.3.1", "0.3.0") > 0);
  assert.ok(compareVersions("0.3.0", "0.10.0") < 0);
  assert.ok(compareVersions("1.0.0", "0.99.99") > 0);
  assert.equal(compareVersions("v0.3.0", "0.3.0"), 0);
  assert.deepEqual(["0.10.0", "0.2.0", "1.0.0", "0.2.10"].sort(compareVersions), [
    "0.2.0",
    "0.2.10",
    "0.10.0",
    "1.0.0",
  ]);
  assert.ok(compareVersions("dev", "0.0.1") < 0);
  assert.equal(compareVersions("dev", "nonsense"), 0);
});

test("a release build has a version; a local Docker build and the desktop app before CI sets one do not", () => {
  assert.equal(releaseVersion("v0.3.1"), "0.3.1");
  assert.equal(releaseVersion("0.0.1"), "0.0.1");
  for (const text of ["dev", "0.0.0", undefined, null]) assert.equal(releaseVersion(text), null);
});

test("only links into the repository on GitHub are kept, since the desktop app opens them in the browser", () => {
  assert.equal(repositoryLink(`${REPO}/issues/22`), `${REPO}/issues/22`);
  assert.equal(
    repositoryLink(`${REPO}/releases/download/v0.3.0/frag16-server-macos-arm64.dmg`),
    `${REPO}/releases/download/v0.3.0/frag16-server-macos-arm64.dmg`,
  );
  for (const url of [
    "http://github.com/TautvydasDerzinskas/Frag16/issues/1",
    "https://github.com/someone/else/issues/1",
    "https://github.com/TautvydasDerzinskas/Frag16-fork/issues/1",
    "https://github.com.example.com/TautvydasDerzinskas/Frag16/issues/1",
    "https://user:pass@github.com/TautvydasDerzinskas/Frag16/issues/1",
    "javascript:alert(1)",
    REPO,
    `${REPO}/${"x".repeat(500)}`,
    42,
  ])
    assert.equal(repositoryLink(url), null, String(url));
});

test("a kept release is read back as far as it is sound", () => {
  assert.deepEqual(parseRelease(release("0.3.1")), release("0.3.1"));
  assert.deepEqual(
    parseRelease({
      ...release("0.3.1"),
      version: "v0.3.1",
      title: "  Map votes  ",
      notes: [
        { kind: "chore", text: "not news" },
        { kind: "feature", text: " kept ", scope: "", url: "https://x.y" },
      ],
      assets: [
        { name: "a.dmg", url: `${REPO}/releases/download/v0.3.1/a.dmg` },
        { name: "b", url: "https://x.y/b" },
      ],
    }),
    release("0.3.1", {
      title: "Map votes",
      notes: [{ kind: "feature", scope: null, text: "kept", url: null }],
      assets: [{ name: "a.dmg", url: `${REPO}/releases/download/v0.3.1/a.dmg` }],
    }),
  );
  for (const bad of [null, [], { ...release("0.3.1"), version: "dev" }, { ...release("0.3.1"), url: "https://x.y" }])
    assert.equal(parseRelease(bad), null);
  assert.equal(parseRelease({ ...release("0.3.1"), publishedAt: Number.NaN }), null);
  assert.equal(parseNote({ kind: "fix", text: "x".repeat(501) }), null);
});

test("releases come newest first, once each, and only the newest are kept", () => {
  const many = Array.from({ length: FEED_LIMIT + 5 }, (_, i) => release(`0.${i}.0`));
  const kept = newestFirst([release("0.2.0", { title: "first" }), ...many]);
  assert.equal(kept.length, FEED_LIMIT);
  assert.equal(kept[0]?.version, `0.${FEED_LIMIT + 4}.0`);
  assert.deepEqual(
    newestFirst([release("0.2.0", { title: "first" }), release("0.10.0"), release("0.2.0")]).map((r) => [
      r.version,
      r.title,
    ]),
    [
      ["0.10.0", null],
      ["0.2.0", "first"],
    ],
  );
});

test("the update check: current on the newest release or a newer build, otherwise how far behind", () => {
  assert.deepEqual(checkForUpdate("0.3.1", list("0.3.1", "0.3.0")), { status: "current", latest: "0.3.1" });
  assert.deepEqual(checkForUpdate("0.4.0", list("0.3.1")), { status: "current", latest: "0.3.1" });
  const check = checkForUpdate("v0.2.0", list("0.3.1", "0.3.0", "0.2.0", "0.1.1"));
  assert.equal(check.status, "available");
  assert.equal(check.status === "available" && check.behind, 2);
  assert.equal(check.status === "available" && check.release.version, "0.3.1");
  assert.deepEqual(checkForUpdate("0.3.0", list("0.2.0", "0.10.0")), {
    status: "available",
    latest: "0.10.0",
    release: release("0.10.0"),
    behind: 1,
  });
});

test("the update check couldn't check without releases, and can't compare a build that isn't a release", () => {
  assert.deepEqual(checkForUpdate("0.3.1", null), { status: "unknown", reason: "unreachable" });
  assert.deepEqual(checkForUpdate("0.3.1", []), { status: "unknown", reason: "unreachable" });
  for (const running of ["dev", "0.0.0", undefined])
    assert.deepEqual(checkForUpdate(running, list("0.3.1")), { status: "unknown", reason: "development" });
});

const flags = (shown: ReturnType<typeof whatsNew>) =>
  shown.releases.map(({ release, installed, unseen }) => [release.version, installed, unseen]);

test("a new install starts at its own version, a local build at the newest release", () => {
  assert.equal(firstSeen("0.3.0", list("0.3.1", "0.3.0")), "0.3.0");
  assert.equal(firstSeen("0.3.0", null), "0.3.0");
  assert.equal(firstSeen("dev", list("0.2.0", "0.3.1")), "0.3.1");
  assert.equal(firstSeen("dev", null), null);
  const shown = whatsNew(list("0.3.1", "0.3.0"), "0.3.1", firstSeen("0.3.1", null));
  assert.equal(shown.unread, 0);
  assert.deepEqual(flags(shown), [
    ["0.3.1", true, false],
    ["0.3.0", true, false],
  ]);
});

test("what's new: the releases after the last one seen, installed or not, newest first", () => {
  const shown = whatsNew(list("0.2.0", "0.3.1", "0.1.0", "0.3.0"), "0.3.0", "0.2.0");
  assert.equal(shown.unread, 2);
  assert.deepEqual(flags(shown), [
    ["0.3.1", false, true],
    ["0.3.0", true, true],
    ["0.2.0", true, false],
    ["0.1.0", true, false],
  ]);
});

test("what's new shows at most a few releases as new to a host who skipped many", () => {
  const shown = whatsNew(list(...Array.from({ length: 9 }, (_, i) => `0.${9 - i}.0`)), "0.9.0", "0.1.0");
  assert.equal(shown.unread, NEW_LIMIT);
  assert.deepEqual(
    shown.releases.filter(({ unseen }) => unseen).map(({ release }) => release.version),
    ["0.9.0", "0.8.0", "0.7.0", "0.6.0", "0.5.0"].slice(0, NEW_LIMIT),
  );
});

test("what's new has nothing new with nothing seen yet, or without releases", () => {
  assert.equal(whatsNew(list("0.3.1"), "0.3.0", null).unread, 0);
  assert.equal(whatsNew(list("0.3.1"), "0.3.0", "not a version").unread, 0);
  assert.deepEqual(whatsNew(null, "0.3.0", "0.2.0"), { releases: [], unread: 0 });
});

test("opening the notes marks the newest release seen, and it never goes back", () => {
  assert.equal(markSeen(list("0.3.1", "0.3.0"), "0.2.0"), "0.3.1");
  assert.equal(markSeen(list("0.3.0"), "0.3.1"), "0.3.1");
  assert.equal(markSeen(null, "0.3.1"), "0.3.1");
  assert.equal(markSeen(list("0.3.1"), null), "0.3.1");
  assert.equal(markSeen(null, null), null);
  assert.equal(whatsNew(list("0.3.1", "0.3.0"), "0.3.0", markSeen(list("0.3.1"), "0.2.0")).unread, 0);
});

test("a desktop app's download is this system's installer, or the release's page", () => {
  const files = ["frag16-server-macos-arm64.dmg", "frag16-server-windows-x64.exe", "frag16-server-linux-x64.AppImage"];
  const installers = {
    "darwin-arm64": { name: files[0] ?? "", system: "macOS" },
    "win32-x64": { name: files[1] ?? "", system: "Windows" },
    "linux-x64": { name: files[2] ?? "", system: "Linux" },
  };
  const out = release("0.4.0", {
    assets: files.map((name) => ({ name, url: `${REPO}/releases/download/v0.4.0/${name}` })),
  });
  assert.deepEqual(downloadFor(out, "darwin", "arm64", installers), { url: out.assets[0]?.url, system: "macOS" });
  assert.deepEqual(downloadFor(out, "win32", "x64", installers), { url: out.assets[1]?.url, system: "Windows" });
  assert.deepEqual(downloadFor(out, "linux", "x64", installers), { url: out.assets[2]?.url, system: "Linux" });
  assert.deepEqual(downloadFor(out, "darwin", "x64", installers), { url: out.url, system: null });
  assert.deepEqual(downloadFor(release("0.4.0"), "darwin", "arm64", installers), {
    url: release("0.4.0").url,
    system: null,
  });
});
