import { expect, it } from "vitest";
import { inventory } from "./inventory";
import { decode, MessageReader } from "./messages";
import { previewState } from "./preview";
import { apply, initialState } from "./state";

const bits = (...ids: number[]) => ids.reduce((mask, id) => mask | (1 << id), 0);
const ammo = { byWeapon: { 4: 12, 9: 13, 25: 11, 16: 6, 12: 6, 26: 8 }, count: { 6: 24, 8: 35, 11: 2, 12: 1, 13: 1 } };

it("keeps the starter kit while switching and only shows weapons still held, even with ammo left", () => {
  const start = bits(31, 29, 16);
  expect(inventory(start, ammo, 29, "none")).toEqual([
    { key: 2, name: "USP", icon: "usp", active: false, count: 24 },
    { key: 3, name: "Knife", icon: "knife", active: true },
  ]);
  const bought = inventory(start | bits(12), ammo, 12, "none");
  expect(bought.map((item) => item.count)).toEqual([24, 24, undefined]);
  expect(inventory(bits(29, 26), ammo, 26, "none").map((item) => item.icon)).toEqual(["deagle", "knife"]);
  expect(inventory(bits(29), ammo, 29, "none").map((item) => item.icon)).toEqual(["knife"]);
  expect(inventory(0, ammo, 29, "none")).toEqual([]);
});

it("orders grenades as key 4 cycles them, stacks doubles, and removes spent grenades", () => {
  const kit = bits(4, 25, 9, 6);
  const items = inventory(kit, ammo, 25, "none");
  expect(items.map((item) => [item.key, item.icon, item.active, item.count])).toEqual([
    [4, "grenade", false, 1],
    [4, "flashbang", true, 2],
    [4, "smokegrenade", false, 1],
    [5, "c4", false, undefined],
  ]);
  const empty = { ...ammo, count: { ...ammo.count, 11: 0 } };
  expect(inventory(kit, empty, 6, "none").map((item) => item.icon)).toEqual(["grenade", "smokegrenade", "c4"]);
});

it("shows night vision on N when owned and lights it independently of the weapon", () => {
  const byte = (value: number) => new MessageReader(Uint8Array.of(value));
  const owned = { name: "ItemStatus", data: decode.ItemStatus(byte(3)) } as const;
  const on = { name: "NVGToggle", data: decode.NVGToggle(byte(1)) } as const;
  let state = apply(initialState(), owned, 0);
  expect(state.hud.nightVision).toBe("off");
  state = apply(apply(state, on, 0), owned, 0);
  const items = inventory(bits(29), ammo, 29, state.hud.nightVision);
  expect(items.map((i) => [i.key, i.active])).toEqual([
    [3, true],
    ["N", true],
  ]);
  state = apply(state, { name: "ItemStatus", data: decode.ItemStatus(byte(2)) }, 0);
  expect(apply(state, on, 0).hud.nightVision).toBe("none");
});

it("gives each weapon a distinct outline and swaps primary and pistol within the same slots", () => {
  const icons = new Set<string>();
  for (let id = 1; id <= 30; id++) {
    if (id === 2) continue; // Reserved, no selectable weapon.
    const [item] = inventory(bits(id), ammo, id, "none");
    expect(item?.active, String(id)).toBe(true);
    icons.add(item!.icon);
  }
  expect(icons.size).toBe(29);
  for (const moment of ["inventory", "swap"] as const) {
    const s = previewState(moment, 0);
    const kit = inventory(s.weaponBits, s.ammo, s.hud.weapon, s.hud.nightVision);
    expect(kit.map((item) => item.key)).toEqual([1, 2, 3, 4, 4, 4]);
    expect(kit.slice(0, 2).map((item) => item.icon)).toEqual(
      moment === "inventory" ? ["mp5navy", "usp"] : ["m4a1", "deagle"],
    );
  }
});
