import assert from "node:assert/strict";
import { test } from "vitest";
import { notesFromChangelog } from "./changelog.ts";

const REPO = "https://github.com/TautvydasDerzinskas/Frag16";

test("a release's notes as GitHub has them", () => {
  // v0.3.1's notes, as semantic-release wrote them.
  const body = [
    `## [0.3.1](${REPO}/compare/v0.3.0...v0.3.1) (2026-12-13)`,
    "",
    "### Bug Fixes",
    "",
    `* **play:** start loading on Play, and start the engine only once it has loaded ([#22](${REPO}/issues/22)) ([63ff2be](${REPO}/commit/63ff2bee3dba30ef07d6b3f2aa20eedfbecbe762))`,
    "",
  ].join("\n");
  assert.deepEqual(notesFromChangelog(body), [
    {
      kind: "fix",
      scope: "play",
      text: "start loading on Play, and start the engine only once it has loaded",
      url: `${REPO}/issues/22`,
    },
  ]);
});

test("each section, with or without a scope or a pull request", () => {
  const body = [
    `## [1.0.0](${REPO}/compare/v0.3.1...v1.0.0) (2027-01-02)`,
    "",
    "### ⚠ BREAKING CHANGES",
    "",
    "* **server:** settings move to the data folder's",
    "  frag16 directory; move them before updating",
    "",
    "### Features",
    "",
    `* list self-hosted servers on frag16.com ([#16](${REPO}/issues/16)) ([86ecd56](${REPO}/commit/86ecd56263912273f8e7edfefea9e2bfa32d5bca))`,
    "",
    "### Bug Fixes",
    "",
    `* **server:** live updates reach the page behind nginx ([7940ff9](${REPO}/commit/7940ff98771d2e9a21fec660a42f0549d3d2b578))`,
    `* **bots:** fill to \`bot_quota\` again ([abc1234](${REPO}/commit/abc1234)), closes [#30](${REPO}/issues/30) #31`,
    "* **rules:** the door, closes on its own",
    "",
    "### Performance Improvements",
    "",
    "* **play:** load **maps** in [parallel](https://example.com/notes)",
    "",
    "### Reverts",
    "",
    '* revert "feat: snow"',
  ].join("\n");
  assert.deepEqual(notesFromChangelog(body), [
    {
      kind: "breaking",
      scope: "server",
      text: "settings move to the data folder's frag16 directory; move them before updating",
      url: null,
    },
    { kind: "feature", scope: null, text: "list self-hosted servers on frag16.com", url: `${REPO}/issues/16` },
    {
      kind: "fix",
      scope: "server",
      text: "live updates reach the page behind nginx",
      url: `${REPO}/commit/7940ff98771d2e9a21fec660a42f0549d3d2b578`,
    },
    { kind: "fix", scope: "bots", text: "fill to bot_quota again", url: `${REPO}/commit/abc1234` },
    { kind: "fix", scope: "rules", text: "the door, closes on its own", url: null },
    { kind: "performance", scope: "play", text: "load maps in parallel", url: null },
    { kind: "revert", scope: null, text: 'revert "feat: snow"', url: null },
  ]);
});

test("sections that aren't news to anyone, and text outside the lists, are skipped", () => {
  const body = [
    "### Miscellaneous Chores",
    "",
    "* **deps:** bump zod",
    "",
    "### Features",
    "",
    "Some words a person added.",
    "* a feature",
    "Not part of it.",
    "",
    "#### Documentation",
    "* docs",
  ].join("\n");
  assert.deepEqual(notesFromChangelog(body), [{ kind: "feature", scope: null, text: "a feature", url: null }]);
  assert.deepEqual(notesFromChangelog(""), []);
  assert.deepEqual(notesFromChangelog("Hello\n\n* a list outside any section"), []);
});

test("a link outside the repository is dropped, and a very long note is cut short", () => {
  const body = [
    "### Bug Fixes",
    "* a fix ([#1](https://github.com/someone/else/issues/1))",
    "* another ([#2](http://example.com/2))",
    `* ${"x".repeat(600)}`,
    "* **scope:** ",
  ].join("\r\n");
  const notes = notesFromChangelog(body);
  assert.deepEqual(notes[0], { kind: "fix", scope: null, text: "a fix", url: null });
  assert.deepEqual(notes[1], { kind: "fix", scope: null, text: "another (#2)", url: null });
  assert.equal(notes[2]?.text.length, 500);
  assert.ok(notes[2]?.text.endsWith("…"));
  assert.equal(notes.length, 3);
});
