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

  it("keeps the HUD's kill feed under the full screen button while the button shows", () => {
    const rule = (text: string, selector: string) =>
      [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, s]) => s?.trim() === selector)?.[2] ?? "";
    const button = rule(css, ".fullscreen");
    const top = Number(button.match(/inset-block-start:\s*(\d+)px/)?.[1]);
    const height = Number(button.match(/block-size:\s*(\d+)px/)?.[1]);
    const taken = Number(rule(css, ".game:has(> .fullscreen)").match(/--corner-taken:\s*(\d+)px/)?.[1]);
    expect(taken).toBeGreaterThan(top + height);
    const overlay = compile(join(import.meta.dirname, "overlay/Overlay.module.scss"), {
      loadPaths: [join(root, "node_modules"), join(root, "packages/theme/scss")],
    }).css;
    // The feed starts at whichever is lower: its own place, or under the button.
    expect(rule(overlay, ".feed")).toMatch(/inset-block-start:\s*max\([^;]*var\(--corner-taken\b/);
  });

  it("puts no blur behind the full screen button, which sits over the game while it's played", () => {
    const fullscreen = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, s]) => s?.trim() === ".fullscreen")?.[2];
    expect(fullscreen).toMatch(/background:/);
    expect(fullscreen).not.toMatch(/backdrop-filter/);
  });
});
