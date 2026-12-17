import { expect, it } from "vitest";
import { magazine } from "./weapons";
import { apply, initialState } from "./state";

it("scales each gun's stripes to its magazine, including when empty", () => {
  expect(magazine(28, 30)).toEqual({ name: "AK-47", capacity: 30, stripes: 30 });
  expect(magazine(26, 0)).toEqual({ name: "Desert Eagle", capacity: 7, stripes: 7 });
  expect(magazine(20, 68)).toEqual({ name: "M249", capacity: 100, stripes: 10 });
  for (const id of [0, 4, 6, 9, 25, 29, 255]) expect(magazine(id, 0)).toBeNull();
  expect(magazine(28, -1)).toBeNull();
});

it("picks up reserves even when the weapon list arrives after the active weapon", () => {
  let state = apply(initialState(), { name: "AmmoX", data: { ammo: 2, count: 60 } }, 0);
  state = apply(state, { name: "CurWeapon", data: { active: true, weapon: 28, clip: 20 } }, 0);
  state = apply(state, { name: "WeaponList", data: { weapon: 28, ammo: 2, slot: 0, name: "weapon_ak47" } }, 0);
  expect(state.hud).toMatchObject({ weapon: 28, clip: 20, reserve: 60 });
});
