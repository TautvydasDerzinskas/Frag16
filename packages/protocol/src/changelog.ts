// A GitHub release's notes as semantic-release writes them (the conventionalcommits preset, .releaserc.json), read
// into the notes What's new shows (releases.ts). For example:
//
//   ## [0.3.1](https://github.com/…/compare/v0.3.0...v0.3.1) (2026-12-13)
//
//   ### Bug Fixes
//
//   * **play:** start loading on Play ([#22](https://github.com/…/issues/22)) ([63ff2be](https://github.com/…/commit/63ff2be…))
import { type NoteKind, parseNote, type ReleaseNote } from "./releases.ts";

/** The preset's section headings, by kind. Other sections (hidden commit types) aren't news to anyone. */
const SECTIONS: Readonly<Record<string, NoteKind>> = {
  "breaking changes": "breaking",
  features: "feature",
  "bug fixes": "fix",
  "performance improvements": "performance",
  reverts: "revert",
};

const SECTION = /^#{3,4}\s+(.+?)\s*$/;
const ITEM = /^[*-]\s+(.+)$/;
const SCOPE = /^\*\*([^*]+?):\*\*\s+/;
/** A reference at the end of an item: `([#22](…/issues/22))` for its pull request, `([63ff2be](…/commit/…))`. */
const REFERENCE = /\s*\(\[(#\d+|[0-9a-f]{7,40})\]\((https:\/\/[^)\s]+)\)\)\s*$/;
/** "…, closes #12" or "…, closes [#12](…) [#13](…)": the preset adds it last, for the issues a commit closes. */
const CLOSES = /,\s+closes(?:\s+(?:\[[^\]]*#\d+\]\([^)\s]*\)|[\w./-]*#\d+))+\s*$/i;

/** Markdown left in a commit's subject, as plain text: links keep their words, emphasis and code marks go. */
function plain(markdown: string): string {
  return markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** One list item: its scope, its words and the link to its pull request, or else its commit. */
function note(kind: NoteKind, item: string): ReleaseNote | null {
  let rest = item.replace(CLOSES, "");
  let pull: string | null = null;
  let commit: string | null = null;
  for (let match = REFERENCE.exec(rest); match; match = REFERENCE.exec(rest)) {
    const [whole, label, url] = match;
    if (label?.startsWith("#")) pull ??= url ?? null;
    else commit ??= url ?? null;
    rest = rest.slice(0, rest.length - whole.length);
  }
  const scope = SCOPE.exec(rest);
  if (scope) rest = rest.slice(scope[0].length);
  const words = plain(rest);
  return parseNote({
    kind,
    scope: scope?.[1] ?? null,
    text: words.length > 500 ? `${words.slice(0, 499)}…` : words,
    url: pull ?? commit,
  });
}

/**
 * The notes in a release's Markdown, in the order written. An item's indented lines after its first belong to it
 * (a breaking change's longer note). Anything else, the release's own heading included, is skipped. A link that
 * doesn't lead into Frag16's repository is left out.
 */
export function notesFromChangelog(markdown: string): ReleaseNote[] {
  const notes: ReleaseNote[] = [];
  let kind: NoteKind | null = null;
  let item: string | null = null;
  const flush = () => {
    const parsed = kind && item ? note(kind, item) : null;
    if (parsed) notes.push(parsed);
    item = null;
  };
  for (const line of markdown.split(/\r?\n/)) {
    const section = SECTION.exec(line);
    if (section) {
      flush();
      kind = SECTIONS[(section[1] ?? "").replace(/^\W+/u, "").toLowerCase()] ?? null;
      continue;
    }
    const start = ITEM.exec(line);
    if (start) {
      flush();
      item = start[1] ?? null;
    } else if (item !== null && /^\s+\S/.test(line)) {
      item += ` ${line.trim()}`;
    } else if (line.trim()) {
      flush();
    }
  }
  flush();
  return notes;
}
