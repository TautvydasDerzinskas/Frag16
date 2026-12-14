import { join } from "node:path";
import { compile } from "sass";
import { describe, expect, it } from "vitest";

// Chrome's GPU process grew without limit (7 GB in a minute, freezing an 8 GB Mac) while the engine drew into a
// hidden WebGL canvas behind the loading view. The canvas must stay visible; opaque overlays cover it instead.
describe("game screen styles", () => {
  const root = join(import.meta.dirname, "../../../..");
  const css = compile(join(import.meta.dirname, "GameScreen.module.scss"), {
    loadPaths: [join(root, "node_modules")],
  }).css;

  it("never hides the engine's canvas", () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) =>
      /\bcanvas\b/.test(selector ?? ""),
    );
    expect(rules.length).toBeGreaterThan(0);
    for (const [, selector, body] of rules) {
      expect(body, selector).not.toMatch(
        /visibility\s*:\s*hidden|display\s*:\s*none|opacity\s*:\s*0(?![.\d]*[1-9])|content-visibility\s*:\s*hidden/,
      );
    }
  });

  it("fades the map's picture in only where motion is welcome, under a scrim", () => {
    const rule = (selector: string) =>
      [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, s]) => s?.trim() === selector)?.[2] ?? "";
    expect(rule(".art")).toMatch(/opacity:\s*0;/);
    expect(rule(".art[data-shown]")).toMatch(/opacity:\s*1;/);
    expect(rule(".art")).not.toMatch(/transition/);
    const motion = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    expect(motion).toMatch(/\.art\s*\{\s*transition:\s*opacity/);
    expect(rule(".scrim")).toMatch(/radial-gradient/);
    expect(rule(".picture")).toMatch(/object-fit:\s*cover/);
  });

  const rule = (text: string, selector: string) =>
    [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, s]) => s?.trim() === selector)?.[2] ?? "";

  it("keeps the HUD's kill feed under the corner's chips while they show", () => {
    const top = Number(rule(css, ".corner").match(/inset-block-start:\s*(\d+)px/)?.[1]);
    const height = Number(rule(css, ".chip").match(/block-size:\s*(\d+)px/)?.[1]);
    const taken = Number(rule(css, ".game:has(> .corner)").match(/--corner-taken:\s*(\d+)px/)?.[1]);
    expect(taken).toBeGreaterThan(top + height);
    const overlay = compile(join(import.meta.dirname, "overlay/Overlay.module.scss"), {
      loadPaths: [join(root, "node_modules"), join(root, "packages/theme/scss")],
    }).css;
    // The feed starts at whichever is lower: its own place, or under the button.
    expect(rule(overlay, ".feed")).toMatch(/inset-block-start:\s*max\([^;]*var\(--corner-taken\b/);
  });

  it("puts no blur behind the corner's chips, which sit over the game while it's played", () => {
    expect(rule(css, ".chip")).toMatch(/background:/);
    expect(css).not.toMatch(/\.(corner|chip)[^{]*\{[^}]*backdrop-filter/);
  });

  it("dims the chips while the game has the mouse, and lights the one pointed at", () => {
    const dim = Number(rule(css, ".corner[data-taken] .chip").match(/opacity:\s*([\d.]+)/)?.[1]);
    const rest = Number(rule(css, ".chip").match(/opacity:\s*([\d.]+)/)?.[1]);
    expect(dim).toBeLessThan(rest);
    expect(rule(css, ".corner .chip:is(:hover, :focus-visible)")).toMatch(/opacity:\s*1;/);
  });

  it("shrinks the chips to their icons in a narrow game, clear of the score bar", () => {
    const narrow = css.slice(css.indexOf("@media (max-width: 760px)"));
    expect(narrow).toMatch(/\.chip\s*\{[^}]*inline-size:\s*34px/);
    expect(narrow).toMatch(/\.chip span,\s*\.chip kbd\s*\{\s*display:\s*none/);
  });

  it("names no keys on the chips on a touch screen", () => {
    const touch = css.slice(css.indexOf("@media (hover: none)"));
    expect(touch).toMatch(/\.chip kbd\s*\{\s*display:\s*none/);
  });
});
