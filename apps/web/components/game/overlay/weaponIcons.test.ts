import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { expect, it } from "vitest";
import type { InventoryIcon } from "../../../lib/game/match/inventory";
import { WeaponIcon } from "./weaponIcons";

// Width / height of each gun in its buy-menu picture, ignoring transparent margins and the USP's loose suppressor.
// Measure the actual ink so a cropped barrel or missing second Elite can't pass just by keeping the same viewBox.
const proportions = {
  glock18: 1.83,
  usp: 1.53,
  p228: 1.38,
  deagle: 1.77,
  fiveseven: 1.48,
  elite: 3.11,
  m3: 3.95,
  xm1014: 4.5,
  mac10: 1.78,
  tmp: 3.25,
  mp5navy: 2.37,
  ump45: 2.09,
  p90: 2.54,
  galil: 3.89,
  famas: 3.18,
  ak47: 3.34,
  m4a1: 3.79,
  sg552: 3.34,
  aug: 2.97,
  scout: 5.12,
  awp: 4.92,
  g3sg1: 3.85,
  sg550: 4.2,
  m249: 2.86,
} satisfies Partial<Record<InventoryIcon, number>>;

it("preserves each inventory gun's side profile proportions", async () => {
  for (const icon of Object.keys(proportions) as (keyof typeof proportions)[]) {
    const svg = renderToStaticMarkup(createElement(WeaponIcon, { icon }));
    const { info } = await sharp(Buffer.from(svg), { density: 288 }).trim().png().toBuffer({ resolveWithObject: true });
    // The centred stroke adds its width to both axes.
    const stroke = 1.65 * 4;
    const ratio = (info.width - stroke) / (info.height - stroke);
    expect(Math.abs(ratio / proportions[icon] - 1), icon).toBeLessThan(0.06);
  }
});
