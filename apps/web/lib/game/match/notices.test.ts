import { describe, expect, it } from "vitest";
import { centreNotice, FIRE_PIPS, noticeSpot, saidByKeypad } from "./notices";
import { apply, initialState, withNotice } from "./state";

describe("centre notices", () => {
  it("puts each notice beside what it's about: buying by the money, the weapon by its ammunition, the rest in the centre", () => {
    expect(centreNotice("#Not_Enough_Money")).toEqual({
      spot: "money",
      tone: "refused",
      icon: "coin",
      text: "Not enough money",
      broke: true,
    });
    expect(centreNotice("#Already_Have_Kevlar_Helmet")).toMatchObject({
      spot: "money",
      tone: "refused",
      text: "You already have armour and a helmet",
    });
    expect(centreNotice("#Switch_To_BurstFire")).toEqual({
      spot: "weapon",
      tone: "mode",
      text: "Burst fire",
      fire: "burst",
    });
    expect(centreNotice("#Weapon_Cannot_Be_Dropped")).toMatchObject({ spot: "weapon", tone: "refused" });
    expect(centreNotice("#C4_Plant_At_Bomb_Spot")).toMatchObject({ spot: "centre", tone: "bomb", icon: "pin" });
    expect(centreNotice("#C4_Defuse_Must_Be_On_Ground")).toMatchObject({
      spot: "centre",
      tone: "info",
      icon: "defuser",
    });
  });

  it("leaves a defuse starting to the keypad, which says KIT or NO KIT where the notice would sit", () => {
    expect(saidByKeypad("#Defusing_Bomb_With_Defuse_Kit")).toBe(true);
    expect(saidByKeypad("#defusing_bomb_without_defuse_kit")).toBe(true);
    expect(centreNotice("#Defusing_Bomb_With_Defuse_Kit")).toBeNull();
    // Arming stopped shows once the keypad has drained away.
    expect(saidByKeypad("#C4_Arming_Cancelled")).toBe(false);
    expect(centreNotice("#C4_Arming_Cancelled")).toMatchObject({ tone: "refused" });
    expect(saidByKeypad("Defusing_Bomb_With_Defuse_Kit")).toBe(false);
  });

  it("reads the game's tokens in any case, as the game's own lookup does", () => {
    expect(centreNotice("#not_enough_money")?.text).toBe("Not enough money");
    expect(centreNotice("#SWITCH_TO_SEMIAUTO")?.fire).toBe("semi");
  });

  it("closes buying for the round's refusals of time and team, and only those", () => {
    for (const token of ["#Cant_buy", "#VIP_cant_buy", "#CT_cant_buy", "#Terrorist_cant_buy"]) {
      expect(centreNotice(token, ["45"])?.buyClosed).toBe(true);
    }
    expect(centreNotice("#Not_Enough_Money")?.buyClosed).toBeUndefined();
    expect(centreNotice("#Cannot_Carry_Anymore")?.buyClosed).toBeUndefined();
  });

  it("names the teammate who dropped or picked up the bomb", () => {
    expect(centreNotice("#Game_bomb_drop", ["Moss"])).toMatchObject({ who: "Moss", text: "dropped the bomb" });
    expect(centreNotice("#Game_bomb_pickup", [""])).toMatchObject({ who: "A teammate", text: "picked up the bomb" });
  });

  it("leaves the game its other tokens and a plugin's own centre text", () => {
    expect(centreNotice("#Cannot_Be_Spectator")).toBeNull();
    expect(centreNotice("Not_Enough_Money")).toBeNull();
    expect(centreNotice("You are now a zombie!")).toBeNull();
    expect(centreNotice("#constructor")).toBeNull();
  });

  it("shows money and weapon notices in the centre while dead, with no money or ammunition to sit beside", () => {
    const broke = centreNotice("#Not_Enough_Money")!;
    expect(noticeSpot(broke, true)).toBe("money");
    expect(noticeSpot(broke, false)).toBe("centre");
    expect(FIRE_PIPS).toEqual({ semi: 1, burst: 3, auto: 5 });
  });

  it("numbers each notice so a repeat shows afresh, and strikes the BUY flag until the next round's clock", () => {
    let s = withNotice(initialState(), centreNotice("#Not_Enough_Money")!, 1000);
    s = withNotice(s, centreNotice("#Not_Enough_Money")!, 1500);
    expect(s.notice).toMatchObject({ id: 2, at: 1500 });
    expect(s.hud.buyClosed).toBe(false);
    s = withNotice(s, centreNotice("#Cant_buy", ["45"])!, 2000);
    expect(s.hud.buyClosed).toBe(true);
    s = withNotice(s, centreNotice("#Switch_To_FullAuto")!, 2500);
    expect(s.hud.buyClosed).toBe(true);
    s = apply(s, { name: "RoundTime", data: { seconds: 115 } }, 60_000);
    expect(s.hud.buyClosed).toBe(false);
  });
});
