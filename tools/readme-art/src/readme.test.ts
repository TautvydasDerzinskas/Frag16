import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cardRow, replaceBlock, slideshowTable } from "./readme";
import { README_WIDTH } from "./layout";
import { CARDS, SECTIONS, SHOTS } from "./sections";
import { captionSvg, escapeXml } from "./svg";

const root = join(import.meta.dirname, "../../..");
const server = SECTIONS.find((section) => section.id === "server-app")!;
const docker = SECTIONS.find((section) => section.id === "docker")!;

describe("sections", () => {
  it("shows only screenshots the site has, once each", () => {
    const shots = [
      ...SECTIONS.flatMap((section) => section.slides.map((slide) => slide.shot)),
      ...CARDS.map((c) => c.shot),
    ];
    for (const shot of shots) expect(existsSync(join(root, SHOTS, shot)), shot).toBe(true);
    const slides = SECTIONS.flatMap((section) => section.slides.map((slide) => `${section.id}/${slide.id}`));
    expect(new Set(slides).size).toBe(slides.length);
  });
});

describe("slideshowTable", () => {
  it("links each thumbnail to its screenshot, in rows of the section's columns", () => {
    const html = slideshowTable(docker, { slideshow: 485, thumb: 133 });
    expect(html).toContain('<img src="docs/assets/readme/slides/docker.webp" width="485"');
    expect(html).toContain(
      `<a href="${SHOTS}/control/console.webp"><img src="docs/assets/readme/thumbs/docker-console.webp" width="133"`,
    );
    expect(html.match(/<br>/g)).toHaveLength(docker.slides.length / docker.columns - 1);
    expect(html).not.toMatch(/\n\s*\n/);
  });

  it("puts one thumbnail a row in a single column", () => {
    const html = slideshowTable(server, { slideshow: 555, thumb: 200 });
    expect(html.match(/<br>/g)).toHaveLength(server.slides.length - 1);
  });

  it("escapes alt text", () => {
    const html = slideshowTable(
      { ...server, alt: 'A "quoted" <b>', slides: [{ ...server.slides[0]!, text: "Tom & Jerry" }] },
      { slideshow: 500, thumb: 100 },
    );
    expect(html).toContain('alt="A &quot;quoted&quot; &lt;b&gt;"');
    expect(html).toContain("Tom &amp; Jerry");
  });
});

describe("cardRow", () => {
  it("links each card where it leads, at its width", () => {
    const html = cardRow(CARDS.filter((card) => card.row === "docker"));
    expect(html).toBe(
      [
        '<p align="center">',
        '  <a href="docs/control-page-private.md"><img src="docs/assets/readme/cards/private.webp" width="400" alt="Keep the control page private: it has no sign-in. An SSH tunnel, or a reverse proxy with HTTPS"></a>',
        `  <a href="docs/updating-and-settings.md"><img src="docs/assets/readme/cards/updates.webp" width="400" alt="Updating and settings: how Frag16 Server tells you about a new release, how to update, and the container's variables"></a>`,
        "</p>",
      ].join("\n"),
    );
  });

  it.each(["install", "docker"] as const)("fits the %s row in the README's width", (row) => {
    const cards = CARDS.filter((card) => card.row === row);
    const width = cards.reduce((sum, card) => sum + card.width, 0) + (cards.length - 1) * 4;
    expect(width).toBeLessThanOrEqual(README_WIDTH);
  });
});

describe("replaceBlock", () => {
  it("replaces what's between the markers, and only that", () => {
    const text = "a\n<!-- readme-art:x -->\nold\n<!-- /readme-art:x -->\nb";
    expect(replaceBlock(text, "x", "new")).toBe("a\n<!-- readme-art:x -->\nnew\n<!-- /readme-art:x -->\nb");
  });

  it("throws without the markers", () => {
    expect(() => replaceBlock("nothing here", "x", "new")).toThrow(/readme-art:x/);
  });
});

describe("svg", () => {
  it("escapes text", () => {
    expect(escapeXml(`<a & "b">`)).toBe("&#60;a &#38; &#34;b&#34;&#62;");
  });

  it("draws a pip for every slide and the caption's words, escaped", () => {
    const svg = captionSvg({
      width: 600,
      height: 96,
      scale: 2,
      label: "Who's playing?",
      tag: "macOS",
      text: "Tom & Jerry",
      count: 5,
      current: 2,
      progress: 0.5,
    });
    expect(svg.match(/<rect x="\d+" y="32"/g)).toHaveLength(5);
    expect(svg).toContain("Who&#39;s playing?");
    expect(svg).toContain("Tom &#38; Jerry");
    expect(svg).toContain('<rect width="300" height="6" fill="url(#seg)"/>');
  });
});
