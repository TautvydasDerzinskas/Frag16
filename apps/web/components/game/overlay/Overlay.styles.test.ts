import { join } from "node:path";
import { compile } from "sass";
import { describe, expect, it } from "vitest";

describe("in-game overlay styles", () => {
  const root = join(import.meta.dirname, "../../../../..");
  const css = compile(join(import.meta.dirname, "Overlay.module.scss"), {
    loadPaths: [join(root, "node_modules"), join(root, "packages/theme/scss")],
  }).css;
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector!.trim(), body: body! }));
  const rule = (selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, s]) => s?.trim() === selector)?.[2] ?? "";

  it("keeps the money above the game's own ammunition counter", () => {
    // The stock counter keeps the bottom-right corner (hiding it would also stop weapon switching), so ours sits
    // at least its height above the bottom edge.
    const bottom = rule(".wallet").match(/inset-block-end:\s*(?:clamp\()?(\d+)px/);
    expect(bottom, ".wallet inset-block-end").not.toBeNull();
    expect(Number(bottom![1])).toBeGreaterThanOrEqual(48);
  });

  it("never gives the buy screen a scrollbar", () => {
    // It fits the window instead: a scrolling buy screen hides items and slows buying down.
    const buy = rules.filter((r) => /\.(buy|buyCats|buyItems|bigTiles|bigTile|cat)\b/.test(r.selector));
    expect(buy.map((r) => r.selector)).toContain(".buyCats,\n  .buyItems");
    for (const r of buy) expect(r.body, r.selector).not.toMatch(/overflow(-[xy]|-block|-inline)?\s*:\s*(auto|scroll)/);
  });

  it("stacks the bottom-left HUD so the status line, flags and health can't overlap", () => {
    // War3FT's race and XP line sat under our health when each part had its own fixed spot.
    expect(rule(".corner")).toMatch(/flex-direction:\s*column/);
    for (const part of [".status", ".war3", ".flags", ".vitals"]) expect(rule(part), part).not.toMatch(/position:\s*absolute/);
  });
});

