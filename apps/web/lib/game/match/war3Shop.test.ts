import { describe, expect, it } from "vitest";
import { parseWar3 } from "./war3";
import { itemPrice, owned, SHOP_ITEMS, shopFor, shopPageOf, war3ShopMenu } from "./war3Shop";

// War3FT's shop menu as menus.inl MENU_Shopmenu writes it: the header (lang MENU_BUY_ITEM), a row per item with its
// price for the player, then Exit.
const shopMenu = (title: string, rows: readonly string[]) =>
  `\\y${title}\\R$  Cost\n\n${rows.map((r) => `${r}\n`).join("")}\n\\w0. Exit`;
const SHOP_1 = shopMenu("Shopmenu 1", [
  "\\w1. Ankh of Reincarnation\\y\\R1230",
  "\\w2. Boots of Speed\\y\\R2050",
  "\\w3. Claws of Attack\\y\\R820",
  "\\w4. Cloak of Shadows\\y\\R656",
  "\\w5. Mask of Death\\y\\R1640",
  "\\w6. Necklace of Immunity\\y\\R656",
  "\\w7. Orb of Frost\\y\\R1640",
  "\\w8. Periapt of Health\\y\\R820",
  "\\w9. Tome of Experience\\y\\R3280",
]);

describe("War3FT's shops", () => {
  it("prices an item as War3FT does: 70% at level 0, full at level 10, full without a race", () => {
    expect(itemPrice(1500, 3, 0)).toBe(1050);
    expect(itemPrice(1500, 3, 4)).toBe(1230);
    expect(itemPrice(1500, 3, 10)).toBe(1500);
    expect(itemPrice(1500, 0, 0)).toBe(1500);
    expect(itemPrice(800, 1, 4)).toBe(656);
  });

  it("lists each page's nine items in War3FT's order", () => {
    expect(SHOP_ITEMS[1].map((i) => i.key)).toEqual([
      "ankh",
      "boots",
      "claw",
      "cloak",
      "mask",
      "necklace",
      "orb",
      "periapt",
      "tome",
    ]);
    expect(SHOP_ITEMS[2].map((i) => i.key)).toEqual([
      "scroll",
      "protectant",
      "helm",
      "amulet",
      "sock",
      "gloves",
      "ring",
      "chameleon",
      "mole",
    ]);
  });

  it("works out a page's prices for the race and level until War3FT's menu comes", () => {
    const shop = shopFor(1, { race: 3, level: 4 });
    expect(shop.page).toBe(1);
    expect(shop.offers.map((o) => [o.key, o.price])).toEqual([
      [1, 1230],
      [2, 2050],
      [3, 820],
      [4, 656],
      [5, 1640],
      [6, 656],
      [7, 1640],
      [8, 820],
      [9, 3280],
    ]);
    expect(shopFor(2, null).offers[8]).toMatchObject({ key: 9, price: 16000, item: { name: "Mole" } });
  });

  it("reads War3FT's shop menu, prices and all", () => {
    const shop = war3ShopMenu(SHOP_1)!;
    expect(shop.page).toBe(1);
    expect(shop.offers).toHaveLength(9);
    expect(shop.offers[2]).toEqual({ key: 3, item: SHOP_ITEMS[1][2], price: 820, disabled: false });
    expect(shop.offers[8]!.price).toBe(3280);
  });

  it("reads shop 2, and an item War3FT greys out", () => {
    const rows = SHOP_ITEMS[2].map((item, i) => `${i === 0 ? "\\d" : "\\w"}${i + 1}. ${item.name}\\y\\R${item.cost}`);
    const shop = war3ShopMenu(shopMenu("Shopmenu 2", rows))!;
    expect(shop.page).toBe(2);
    expect(shop.offers[0]).toMatchObject({ key: 1, disabled: true, price: 6000 });
    expect(shop.offers[1]).toMatchObject({ key: 2, disabled: false, item: { key: "protectant" } });
  });

  it("matches items by place, as War3FT's language file misspells one (Sock of the Feater)", () => {
    const text = SHOP_1.replace("Shopmenu 1", "Shopmenu 2").replace("Boots of Speed", "Sock of the Feater");
    expect(war3ShopMenu(text)!.offers[1]!.item.key).toBe("protectant");
  });

  it("leaves other menus alone", () => {
    expect(war3ShopMenu("\\yBuy Extra Items\n\\w1. Antidote\\y 15\n\\w0. Exit")).toBeUndefined();
    expect(war3ShopMenu(SHOP_1.replace("\\w9. Tome of Experience\\y\\R3280\n", ""))).toBeUndefined();
  });

  it("knows the buy screen's shop categories: 9 and 0", () => {
    expect(shopPageOf(9)).toBe(1);
    expect(shopPageOf(10)).toBe(2);
    expect(shopPageOf(8)).toBeNull();
    expect(shopPageOf(null)).toBeNull();
  });

  it("counts what the player owns from the status line, charges included", () => {
    const war3 = parseWar3("Orc Level: 4   XP: 420/600 Claw and Ring[3]");
    expect(owned(war3, "claw")).toBe(1);
    expect(owned(war3, "ring")).toBe(3);
    expect(owned(war3, "boots")).toBe(0);
    expect(owned(null, "claw")).toBe(0);
  });
});
