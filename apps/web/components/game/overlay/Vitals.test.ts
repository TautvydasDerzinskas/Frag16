import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PREVIEW_ME, previewState } from "../../../lib/game/match/preview";
import { MatchStore } from "../../../lib/game/match/store";
import { Hud } from "./Hud";
import { TextMenu } from "./Menus";
import css from "./Vitals.module.scss";

it("shows damage and the active gun, with no duplicate counter on the native fallback", () => {
  const store = new MatchStore();
  store.update(() => previewState("war3Skills", Date.now()));
  const draw = (customAmmo = true) =>
    renderToStaticMarkup(
      createElement(Hud, { store, customAmmo, me: PREVIEW_ME, players: undefined, command: () => {} }),
    );
  const wounded = draw();
  expect(wounded).toContain(css.blood);
  expect(wounded).toContain('aria-label="AK-47 23 / 90"');
  expect(draw(false)).not.toContain(css.ammo);
  store.dispatch({ name: "Health", data: { health: 115 } });
  store.dispatch({ name: "CurWeapon", data: { active: true, weapon: 26, clip: 0 } });
  const empty = draw();
  expect(empty).not.toContain(css.blood);
  expect(empty).toContain('aria-label="Desert Eagle 0 / 0"');
  store.dispatch({ name: "Health", data: { health: 0 } });
  expect(draw()).not.toContain(css.ammo);
});

it("renders War3FT effects and ranks with a usable 0 key and server-locked choices", () => {
  const { menu } = previewState("war3Skills", Date.now());
  if (menu?.kind !== "text") throw new Error("Missing skill menu");
  const html = renderToStaticMarkup(createElement(TextMenu, { menu: menu.menu, keys: 0x207, pick: () => {} }));
  expect(html).toContain("Choose a skill");
  expect(html).toContain("Start each round with extra HP.");
  expect(html).toContain("1 → 2");
  expect(html).toContain("<kbd>0</kbd>");
  expect(html).toMatch(/disabled=""[^>]*><kbd>4<\/kbd><b>Teleport<\/b><em>Locked<\/em>/);
});
