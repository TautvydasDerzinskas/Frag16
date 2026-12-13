import { describe, expect, it } from "vitest";
import { parseTextMenu } from "./menu";
import { zombieShop } from "./zombieShop";

// The menus as ZP 5.0.8 and AMX Mod X send them (zp50_main_menu, zp50_items, zp50_class_zombie, zp50_buy_menus).
const MAIN =
  "\\yZombie Plague 5.0.8\n\n\\r1.\\w Buy Weapons\n\\r2.\\w Buy Extra Items\n\\r3.\\w Choose Zombie Class\n\\d4. Choose Human Class\n" +
  "\\r5.\\w Unstuck\n\\r6.\\w Help\n\n\\r7.\\w Choose Team\n\n\\d9. Admin Menu\n\n\\r0.\\w Exit";
const ITEMS =
  "\\yBuy Extra Items:\\r 1/2\n\n\\r1.\\w Napalm Nade \\y10 \\w\n\\r2.\\w Frost Nade \\y10 \\w\n\\r3.\\w Flare \\y10 \\w\n" +
  "\\r4.\\w AWP Magnum Sniper \\y10 \\w\n\\r5.\\w \\dAntidote 15 \n\\r6.\\w Infection Bomb \\y20 \\w\n\\r7.\\w Jetpack \\y30 \\w\n\n\\d8. Back\n\\r9.\\w Next\n\\r0.\\w Exit";
const CLASSES =
  "\\yChoose Zombie Class\\r\n\n\\r1.\\w \\rClassic Zombie \\y=Balanced= \\w\n\\r2.\\w Raptor Zombie \\yHP-- Speed++ Knockback++ \\w\n" +
  "\\r3.\\w \\dLight Zombie HP- Jump+ Knockback+ \n\\r4.\\w Fat Zombie \\yHP++ Speed- Knockback-- \\w\n\\r5.\\w Hunter \\yClaws++ \\w\n\n\\r0.\\w Exit";
const WEAPONS =
  "\\yPrimary Weapon \\r[1-7]\n\n\\r1.\\w IMI Galil\n\\r2.\\w Famas\n\\r3.\\w M4A1 Carbine\n\\r4.\\w AK-47 Kalashnikov\n" +
  "\\r5.\\w SG-552 Commando\n\\r6.\\w Steyr AUG A1\n\\r7.\\w Schmidt Scout\n\n\\r8.\\w Remember Selection \\y[Disabled]\n\n\\r9.\\w Next/Back\n\n\\r0.\\w Exit";

const shop = (text: string) => zombieShop(text, parseTextMenu(text));

describe("Zombie Plague's menus as a shop", () => {
  it("turns the main menu into tiles with pictures, greying what you can't open", () => {
    const main = shop(MAIN)!;
    expect(main).toMatchObject({ kind: "main", title: "Zombie Plague 5.0.8" });
    expect(main.cards.map((c) => [c.key, c.name, c.picture.kind === "icon" && c.picture.icon, c.disabled])).toEqual([
      [1, "Buy Weapons", "aim", false],
      [2, "Buy Extra Items", "pack", false],
      [3, "Choose Zombie Class", "zombie", false],
      [4, "Choose Human Class", "human", true],
      [5, "Unstuck", "arrows", false],
      [6, "Help", "help", false],
      [7, "Choose Team", "team", false],
      [9, "Admin Menu", "shield", true],
    ]);
    expect(main.nav).toEqual([{ key: 10, label: "Exit", disabled: false }]);
  });

  it("reads extra items' names and prices, with the buy screen's pictures for weapons and grenades", () => {
    const items = shop(ITEMS)!;
    expect(items).toMatchObject({ kind: "items", title: "Buy Extra Items", page: "1/2" });
    expect(items.cards.map((c) => [c.name, c.cost, c.picture])).toEqual([
      // ZP's grenades replace the game's: napalm is the HE grenade, frost the flashbang, the flare the smoke grenade.
      ["Napalm Nade", 10, { kind: "image", path: "cstrike/gfx/vgui/hegrenade.tga" }],
      ["Frost Nade", 10, { kind: "image", path: "cstrike/gfx/vgui/flashbang.tga" }],
      ["Flare", 10, { kind: "image", path: "cstrike/gfx/vgui/smokegrenade.tga" }],
      ["AWP Magnum Sniper", 10, { kind: "image", path: "cstrike/gfx/vgui/awp.tga" }],
      ["Antidote", 15, { kind: "icon", icon: "vial" }],
      ["Infection Bomb", 20, { kind: "icon", icon: "bomb" }],
      // An item another plugin adds gets a plain picture.
      ["Jetpack", 30, { kind: "icon", icon: "pack" }],
    ]);
    expect(items.nav.map((n) => [n.key, n.label, n.disabled])).toEqual([
      [8, "Back", true],
      [9, "Next", false],
      [10, "Exit", false],
    ]);
  });

  it("reads the menus exactly as a ZP server sent them to the web client", () => {
    // Recorded from the dev server with 9 ammo packs, when every item (10 packs) is out of reach and ZP greys it.
    const items =
      "\\yBuy Extra Items:\\r 1/2\n\\w\n\\r1.\\w \\dNapalm Nade 10 \n\\r2.\\w \\dFrost Nade 10 \n\\r3.\\w \\dFlare 10 \n" +
      "\\r4.\\w \\dAWP Magnum Sniper 10 \n\\r5.\\w \\dM249 Para Machinegun 10 \n\\r6.\\w \\dSG550 Auto-Sniper 10 \n\\r7.\\w \\dG3SG1 Auto-Sniper 10 \n\n" +
      "\\d8. Back\n\\w\\r9. \\wNext\n\\r0. \\wExit\n";
    const read = shop(items)!;
    expect(read).toMatchObject({ kind: "items", title: "Buy Extra Items", page: "1/2" });
    expect(read.cards.map((c) => [c.name, c.cost, c.disabled, c.picture.kind === "image" && c.picture.path])).toEqual([
      ["Napalm Nade", 10, true, "cstrike/gfx/vgui/hegrenade.tga"],
      ["Frost Nade", 10, true, "cstrike/gfx/vgui/flashbang.tga"],
      ["Flare", 10, true, "cstrike/gfx/vgui/smokegrenade.tga"],
      ["AWP Magnum Sniper", 10, true, "cstrike/gfx/vgui/awp.tga"],
      ["M249 Para Machinegun", 10, true, "cstrike/gfx/vgui/m249.tga"],
      ["SG550 Auto-Sniper", 10, true, "cstrike/gfx/vgui/sg550.tga"],
      ["G3SG1 Auto-Sniper", 10, true, "cstrike/gfx/vgui/g3sg1.tga"],
    ]);
    expect(read.nav.map((n) => [n.key, n.label, n.disabled])).toEqual([
      [8, "Back", true],
      [9, "Next", false],
      [10, "Exit", false],
    ]);
    const classes =
      "\\yChoose Zombie Class\\r\n\\w\n\\r1.\\w Classic Zombie \\y=Balanced= \\w\n\\r2.\\w Raptor Zombie \\yHP-- Speed++ Knockback++ \\w\n" +
      "\\r3.\\w Light Zombie \\yHP- Jump+ Knockback+ \\w\n\\r4.\\w Fat Zombie \\yHP++ Speed- Knockback-- \\w\n" +
      "\\r5.\\w Leech Zombie \\yHP- Knockback+ Leech++ \\w\n\\r6.\\w Rage Zombie \\yHP+ Speed+ Radioactivity++ \\w\n\n\n\\r0. \\wExit\n";
    expect(shop(classes)!.cards.map((c) => [c.name, c.health, c.current])).toEqual([
      ["Classic Zombie", 1800, false],
      ["Raptor Zombie", 900, false],
      ["Light Zombie", 1400, false],
      ["Fat Zombie", 2700, false],
      ["Leech Zombie", 1300, false],
      ["Rage Zombie", 2250, false],
    ]);
  });

  it("greys an item ZP writes in grey, though the menu lets you pick its row", () => {
    expect(shop(ITEMS)!.cards.find((c) => c.name === "Antidote")).toMatchObject({ disabled: true, cost: 15 });
    expect(shop(ITEMS)!.cards.find((c) => c.name === "Flare")?.disabled).toBe(false);
  });

  it("shows each zombie class's model in its own pose, its health against the toughest, and which is yours", () => {
    const classes = shop(CLASSES)!;
    expect(classes).toMatchObject({ kind: "zombieClass", title: "Choose Zombie Class", toughest: 2700 });
    expect(classes.cards.map((c) => [c.name, c.sub, c.health, c.current, c.disabled])).toEqual([
      ["Classic Zombie", "Balanced", 1800, true, false],
      ["Raptor Zombie", "HP-- Speed++ Knockback++", 900, false, false],
      // Grey rows come without ZP's colours; its own class names say where the description starts.
      ["Light Zombie", "HP- Jump+ Knockback+", 1400, false, true],
      ["Fat Zombie", "HP++ Speed- Knockback--", 2700, false, false],
      // A class another plugin adds: its name and description, no health we could know.
      ["Hunter", "Claws++", undefined, false, false],
    ]);
    const figures = classes.cards.map((c) =>
      c.picture.kind === "figure" ? [c.picture.model, c.picture.sequence] : null,
    );
    expect(figures[0]).toEqual(["zombie_source", "ref_aim_knife"]);
    expect(figures[1]).toEqual(["zombie_source", "run"]);
    // One model for every zombie, so each known class gets a pose of its own.
    expect(new Set(classes.cards.slice(0, 4).map((c) => JSON.stringify(c.picture))).size).toBe(4);
  });

  it("shows the free weapons with the buy screen's pictures, and keeps the menu's own controls in its footer", () => {
    const weapons = shop(WEAPONS)!;
    expect(weapons).toMatchObject({ kind: "weapons", title: "Primary Weapon" });
    expect(weapons.cards.map((c) => c.picture.kind === "image" && c.picture.path.replace(/^.*\/|\.tga$/g, ""))).toEqual(
      ["galil", "famas", "m4a1", "ak47", "sg552", "aug", "scout"],
    );
    expect(weapons.cards.every((c) => c.sub === "Free")).toBe(true);
    expect(weapons.nav.map((n) => n.label)).toEqual(["Remember Selection [Disabled]", "Next/Back", "Exit"]);
  });

  it("leaves other menus, and ZP in other languages, to the plain list", () => {
    expect(shop("\\yWarcraft 3 Menu\n\\r1.\\w Select race\n\\r0.\\w Exit")).toBeUndefined();
    expect(shop("\\yElegir Clase de Zombie\n\\r1.\\w Zombie Clasico\n\\r0.\\w Salir")).toBeUndefined();
  });
});
