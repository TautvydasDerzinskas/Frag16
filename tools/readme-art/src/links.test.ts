// Every relative link and image in the README and the docs beside it leads somewhere: the file is there, and a
// #section of a Markdown file is one of its headings, as GitHub names them.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../../..");
const pages = [
  "README.md",
  ...readdirSync(join(root, "docs"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => `docs/${name}`),
];

/** The Markdown without its code, where a link is only text. */
const prose = (markdown: string): string => markdown.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");

/** A heading's anchor as GitHub makes it: lower case, punctuation gone, spaces to hyphens. */
function slug(heading: string): string {
  return heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

function anchors(markdown: string): Set<string> {
  const seen = new Map<string, number>();
  const found = new Set<string>();
  for (const [, heading] of prose(markdown).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const base = slug(heading!);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    found.add(count ? `${base}-${count}` : base);
  }
  return found;
}

function targets(markdown: string): string[] {
  const text = prose(markdown);
  const links = [...text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]!);
  const attributes = [...text.matchAll(/\b(?:src|href|srcset)="([^"]+)"/g)].map((m) => m[1]!);
  return [...links, ...attributes].filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target));
}

describe("links in the README and docs", () => {
  it("finds headings as GitHub names them", () => {
    expect(slug("A real Counter-Strike 1.6 server")).toBe("a-real-counter-strike-16-server");
    expect(slug("Frag16's game client")).toBe("frag16s-game-client");
    expect(slug("Docker: the control page")).toBe("docker-the-control-page");
  });

  it.each(pages)("%s leads only to files and sections that are there", (page) => {
    const missing: string[] = [];
    for (const target of targets(readFileSync(join(root, page), "utf8"))) {
      const [path = "", anchor] = target.split("#");
      const file = path ? join(dirname(join(root, page)), decodeURIComponent(path)) : join(root, page);
      if (!existsSync(file)) {
        missing.push(target);
        continue;
      }
      if (anchor && file.endsWith(".md") && !anchors(readFileSync(file, "utf8")).has(anchor)) {
        missing.push(`${target} (no such section in ${relative(root, file)})`);
      }
    }
    expect(missing).toEqual([]);
  });
});
