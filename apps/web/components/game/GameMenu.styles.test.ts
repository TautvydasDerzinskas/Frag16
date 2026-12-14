import { join } from "node:path";
import { compile } from "sass";
import { describe, expect, it } from "vitest";

describe("the Esc menu's styles", () => {
  const root = join(import.meta.dirname, "../../../..");
  const css = compile(join(import.meta.dirname, "GameMenu.module.scss"), {
    loadPaths: [join(root, "node_modules")],
  }).css;
  /** The body of the first rule for `selector`, inside `within` (an @media block's text) or anywhere. */
  const rule = (selector: string, within = css) =>
    [...within.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, s]) => s?.trim() === selector)?.[2] ?? "";
  const media = (query: string) => {
    const at = css.indexOf(`@media ${query}`);
    expect(at, query).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf("\n}", at));
  };

  it("lays darkened glass over the whole game, blurred", () => {
    const cover = rule(".cover");
    expect(cover).toMatch(/position:\s*absolute/);
    expect(cover).toMatch(/inset:\s*0/);
    expect(cover).toMatch(/(?<!-webkit-)backdrop-filter:\s*blur\(/);
    expect(cover).toMatch(/radial-gradient/);
  });

  it("drops the blur for players who ask for less transparency", () => {
    expect(rule(".cover", media("(prefers-reduced-transparency: reduce)"))).toMatch(
      /(?<!-webkit-)backdrop-filter:\s*none/,
    );
  });

  it("fades in and beats only where motion is welcome", () => {
    const motion = media("(prefers-reduced-motion: no-preference)");
    expect(rule(".cover", motion)).toMatch(/animation:/);
    expect(rule(".dot", motion)).toMatch(/animation:/);
    // Outside any @media block, nothing moves.
    const still = css.replace(/@media[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
    expect(rule(".cover", still)).not.toMatch(/animation/);
    expect(rule(".dot", still)).toMatch(/background/);
    expect(rule(".dot", still)).not.toMatch(/animation/);
  });

  it("names no keys and explains no Esc on touch screens", () => {
    expect(media("(hover: none)")).toMatch(/\.menu kbd,\s*\.note\s*\{\s*display:\s*none/);
  });

  it("lines tiles up at the top while some show keys, and centres them on touch screens with none", () => {
    expect(rule(".tile")).toMatch(/align-content:\s*start/);
    expect(rule(".tile", media("(hover: none)"))).toMatch(/align-content:\s*center/);
  });
});
