import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MatchStore } from "../../../lib/game/match/store";
import { Hud } from "./Hud";
import css from "./Overlay.module.scss";

function player(team: "T" | "CT") {
  const store = new MatchStore();
  store.dispatch({ name: "TeamInfo", data: { player: 1, team } });
  store.dispatch({ name: "Health", data: { health: 100 } });
  return (icon: string, status: number) => {
    store.dispatch({ name: "StatusIcon", data: { icon, status } });
    return renderToStaticMarkup(createElement(Hud, { store, me: 1, players: undefined, command: () => {} }));
  };
}

it("lights the field pack only while its carrier is in the plant zone", () => {
  const show = player("T");
  const carrying = show("c4", 1);
  expect(carrying).toContain(css.bombIcon);
  expect(carrying).not.toContain(css.bombZone);
  const zone = show("c4", 2);
  expect(zone).toContain(css.bombZone);
  expect(zone).toContain(css.bombIcon);
  expect(zone).toContain("PLANT HERE");
  expect(show("c4", 1)).toBe(carrying);
  expect(show("c4", 0)).not.toContain(css.bombIcon);
});

it("shows the field pouch while the player has a defusal kit", () => {
  const show = player("CT");
  expect(show("defuser", 1)).toContain(css.defuserIcon);
  expect(show("defuser", 0)).not.toContain(css.defuserIcon);
});

it("shows the live inventory above the ammo counter only while playing", () => {
  const store = new MatchStore();
  const draw = () => renderToStaticMarkup(createElement(Hud, { store, me: 1, players: undefined, command: () => {} }));
  store.update((s) => ({ ...s, weaponBits: (1 << 29) | (1 << 17) }));
  expect(draw()).not.toContain('aria-label="Inventory"');
  store.dispatch({ name: "TeamInfo", data: { player: 1, team: "T" } });
  store.dispatch({ name: "CurWeapon", data: { active: true, weapon: 29, clip: -1 } });
  expect(draw()).toContain('aria-label="3 · Knife" aria-current="true"');
  expect(draw()).toContain('data-icon="glock18"');
  store.dispatch({ name: "Health", data: { health: 0 } });
  expect(draw()).not.toContain('aria-label="Inventory"');
});
