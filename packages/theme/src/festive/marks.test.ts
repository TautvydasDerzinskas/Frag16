import { describe, expect, it } from "vitest";
import { FESTIVE_DAYS } from "./days.ts";
import { FAVICON_BOX, faviconHref, faviconSvg, markBody, markSvg } from "./marks.ts";

/** The tags an SVG string opens and doesn't close, or closes without opening; empty when it nests properly. */
function unbalanced(svg: string): string[] {
  const open: string[] = [];
  const wrong: string[] = [];
  for (const [tag, closing, name, selfClosing] of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    if (selfClosing) continue;
    if (!closing) open.push(name ?? tag);
    else if (open.pop() !== name) wrong.push(tag);
  }
  return [...wrong, ...open];
}

describe("markBody", () => {
  it("draws every festive day, each its own way, and the plain mark otherwise", () => {
    const drawings = FESTIVE_DAYS.filter((day) => day !== "aprilFools").map(markBody);
    expect(new Set(drawings).size).toBe(drawings.length);
    expect(drawings).not.toContain(markBody(null));
    // April Fools' is the plain mark, turned over by its class or in the tab icon.
    expect(markBody("aprilFools")).toBe(markBody(null));
  });

  it("keeps the 16 in every mark", () => {
    for (const day of [...FESTIVE_DAYS, null]) expect(markBody(day)).toContain('d="M46 42H57V86H46V54H39V49Z"');
  });

  it("nests its tags properly", () => {
    for (const day of [...FESTIVE_DAYS, null]) expect(unbalanced(markSvg(day, 24)), String(day)).toEqual([]);
  });

  it("uses no ids, styles or scripts, so a page can show it twice under a strict content policy", () => {
    for (const day of FESTIVE_DAYS) {
      const svg = markSvg(day, 24);
      expect(svg).not.toMatch(/\bid=|<style|\bstyle=|<script|\bon[a-z]+=/i);
    }
  });
});

describe("markSvg", () => {
  it("is an inline SVG of the given size, hidden from screen readers (the host carries the name)", () => {
    const svg = markSvg("christmas", 30);
    expect(svg).toMatch(/^<svg class="festive-mark" viewBox="0 0 128 128" width="30" height="30" aria-hidden="true"/);
    expect(svg.endsWith("</svg>")).toBe(true);
  });

  it("draws with SVG's own defaults where a page's icon rules would reach it", () => {
    expect(markSvg("christmas", 24)).toContain(
      '<g fill="#000" stroke="none" stroke-width="1" stroke-linecap="butt" stroke-linejoin="miter">',
    );
  });

  it("turns the mark over on April Fools' Day only", () => {
    expect(markSvg("aprilFools", 24)).toContain('class="festive-mark festive-mark--turned"');
    expect(markSvg("halloween", 24)).not.toContain("festive-mark--turned");
    expect(markSvg(null, 24)).not.toContain("festive-mark--turned");
  });

  it("lets the flames flicker", () => {
    for (const day of ["birthday", "hanukkah", "diwali"] as const) expect(markSvg(day, 24)).toContain("festive-flame");
  });
});

describe("faviconSvg", () => {
  it("is a standalone SVG file with room for what a festive drawing puts past the mark", () => {
    expect(faviconSvg("christmas")).toMatch(
      new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FAVICON_BOX}">`),
    );
    expect(faviconSvg(null)).toContain('viewBox="0 0 128 128"');
  });

  it("turns April Fools' over in the drawing itself, as a tab icon has no stylesheet", () => {
    expect(faviconSvg("aprilFools")).toContain('<g transform="rotate(180 64 64)">');
    expect(faviconSvg("aprilFools")).not.toContain("festive-mark--turned");
  });

  it('is a data: URL a <link rel="icon"> can use', () => {
    const href = faviconHref("halloween");
    expect(href.startsWith("data:image/svg+xml,")).toBe(true);
    expect(href).not.toMatch(/[\s"<>#]/);
    expect(decodeURIComponent(href.slice("data:image/svg+xml,".length))).toBe(faviconSvg("halloween"));
  });
});
