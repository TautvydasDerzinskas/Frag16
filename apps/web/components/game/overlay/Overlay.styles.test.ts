import { join } from "node:path";
import { compile } from "sass";
import { describe, expect, it } from "vitest";

describe("in-game overlay styles", () => {
  const root = join(import.meta.dirname, "../../../../..");
  const css = compile(join(import.meta.dirname, "Overlay.module.scss"), {
    loadPaths: [join(root, "node_modules"), join(root, "packages/theme/scss")],
  }).css;
  const rule = (selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, s]) => s?.trim() === selector)?.[2] ?? "";

  it("keeps the money above the game's own ammunition counter", () => {
    // The stock counter keeps the bottom-right corner (hiding it would also stop weapon switching), so ours sits
    // at least its height above the bottom edge.
    const bottom = rule(".wallet").match(/inset-block-end:\s*(?:clamp\()?(\d+)px/);
    expect(bottom, ".wallet inset-block-end").not.toBeNull();
    expect(Number(bottom![1])).toBeGreaterThanOrEqual(48);
  });
});
