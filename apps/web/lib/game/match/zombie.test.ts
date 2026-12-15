import { describe, expect, it } from "vitest";
import { replacedByUs } from "./attach";
import { decode, MessageReader } from "./messages";
import { apply, initialState, type MatchState } from "./state";
import { isMoment, type Moment, PREVIEW_ME, PREVIEW_PLAYERS, previewState } from "./preview";
import { MatchStore } from "./store";
import { applySlot, BANNER_MS, initialZombie, roleTone, SLOTS, WINNER_MS, type Zombie, zombieBanner } from "./zombie";
import type { Kill } from "./killFeed";
import { zombieShop } from "./zombieShop";

const value = (index: number, v: number) => ({ name: "StatusValue" as const, data: { index, value: v } });
const death = (killer: number, victim: number, weapon: string) => ({
  name: "DeathMsg" as const,
  data: { killer, victim, headshot: false, weapon },
});
const zombie = (change: Partial<Zombie>): Zombie => ({ ...initialZombie(), ...change });
const names: Record<number, string> = { 3: "Ghost", 5: "Rook", 7: "Moss" };
const nameOf = (i: number) => names[i];
const ME = 5;

describe("Zombie Plague bridge", () => {
  it("reads the bridge's slots, as unsigned numbers, into the zombie state", () => {
    let z = applySlot(null, SLOTS.role, 3, 0);
    expect(z.role).toBe("first");
    // 40,000 health arrives as a short the reader takes as signed.
    const short = decode.StatusValue(new MessageReader(Uint8Array.of(SLOTS.health, 40000 & 0xff, 40000 >> 8))).value;
    expect(short).toBeLessThan(0);
    z = applySlot(z, SLOTS.health, short, 0);
    expect(z.health).toBe(40000);
    z = applySlot(z, SLOTS.mode, 4, 1000);
    expect(z).toMatchObject({ mode: "nemesis", modeAt: 1000 });
    expect(applySlot(z, SLOTS.mode, 99, 0).mode).toBe("other");
    expect(applySlot(z, SLOTS.mode, 0, 0)).toMatchObject({ mode: null, modeAt: null });
    expect(applySlot(z, SLOTS.winner, 2, 2000)).toMatchObject({ winner: "humans", winnerAt: 2000 });
    expect(applySlot(z, SLOTS.picked, 7, 0).picked).toBe(7);
    expect(applySlot(z, SLOTS.picked, 0, 0).picked).toBeNull();
    // Nothing new keeps the same object, so the HUD doesn't re-render; the mode keeps the time it started.
    expect(applySlot(z, SLOTS.role, 3, 5000)).toBe(z);
    expect(applySlot(z, SLOTS.mode, 4, 5000)).toBe(z);
  });

  it("reads the player watched, and keeps each of their numbers until the bridge sends it again", () => {
    let z = applySlot(null, SLOTS.watched, 7, 0);
    z = applySlot(z, SLOTS.watchedRole, 2, 0);
    z = applySlot(z, SLOTS.watchedHealth, 1240, 0);
    z = applySlot(z, SLOTS.watchedMaxHealth, 1800, 0);
    expect(z.watched).toEqual({ player: 7, role: "zombie", health: 1240, maxHealth: 1800, armor: 0 });
    // The camera moves on to another zombie with the same full health: the bridge sends only what changed.
    z = applySlot(z, SLOTS.watched, 8, 0);
    z = applySlot(z, SLOTS.watchedHealth, 1800, 0);
    expect(z.watched).toEqual({ player: 8, role: "zombie", health: 1800, maxHealth: 1800, armor: 0 });
    expect(applySlot(z, SLOTS.watchedArmor, 100, 0).watched.armor).toBe(100);
    expect(applySlot(z, SLOTS.watchedHealth, 1800, 5000)).toBe(z);
    // Our own numbers are untouched.
    expect(z).toMatchObject({ role: "none", health: 0 });
  });

  it("keeps the bridge's slots out of the status line's values, and the game never sees them", () => {
    let s: MatchState = apply(initialState(), value(SLOTS.zombies, 4), 0);
    s = apply(s, value(2, 9), 0);
    expect(s.zombie).toMatchObject({ zombies: 4 });
    expect(s.status.values).toEqual({ 2: 9 });
    expect(apply(s, value(SLOTS.zombies, 4), 0)).toBe(s);
    const store = new MatchStore();
    expect(replacedByUs(store, "StatusValue", Uint8Array.of(SLOTS.humans, 3, 0))).toBe(true);
    expect(replacedByUs(store, "StatusValue", Uint8Array.of(2, 3, 0))).toBe(false);
    for (const slot of [SLOTS.watched, SLOTS.watchedArmor])
      expect(replacedByUs(store, "StatusValue", Uint8Array.of(slot, 3, 0))).toBe(true);
    // Between the two ranges are other plugins' slots, which aren't Zombie Plague's.
    for (let slot = SLOTS.picked + 1; slot < SLOTS.watched; slot++)
      expect(apply(initialState(), value(slot, 1), 0).zombie).toBeNull();
  });

  it("feeds deaths and infections, and an infected player lives on", () => {
    let s = apply(initialState(), death(3, 7, "infection"), 100);
    expect(s.players[7]?.dead ?? false).toBe(false);
    expect(s.kills).toEqual([{ killer: 3, victim: 7, weapon: "infection", headshot: false, at: 100 }]);
    s = apply(s, death(7, 3, "m4a1"), 200);
    expect(s.players[3]?.dead).toBe(true);
    for (let i = 0; i < 10; i++) s = apply(s, death(1, 2, "knife"), 300 + i);
    expect(s.kills).toHaveLength(8);
    expect(s.kills.at(-1)?.at).toBe(309);
  });
});

describe("Zombie Plague banner", () => {
  it("counts down to the infection", () => {
    expect(zombieBanner(zombie({ countdown: 7 }), [], ME, nameOf, 0)).toEqual({
      tone: "warn",
      icon: null,
      big: "7",
      title: "SECONDS TO INFECTION",
      sub: "One player is about to turn. Spread out.",
      until: null,
    });
    expect(zombieBanner(zombie({ countdown: 1 }), [], ME, nameOf, 0)?.title).toBe("SECOND TO INFECTION");
    expect(zombieBanner(zombie({}), [], ME, nameOf, 0)).toBeNull();
  });

  it("gives the nemesis and the survivor their own colour and picture, with the picked player's portrait", () => {
    expect(zombieBanner(zombie({ mode: "nemesis", modeAt: 0, picked: 3 }), [], ME, nameOf, 0)).toMatchObject({
      tone: "nemesis",
      icon: "nemesis",
      title: "NEMESIS",
      portrait: 3,
    });
    expect(
      zombieBanner(zombie({ mode: "survivor", modeAt: 0, picked: ME, maxHealth: 1000 }), [], ME, nameOf, 0),
    ).toMatchObject({
      tone: "survivor",
      icon: "survivor",
      title: "YOU'RE THE SURVIVOR",
      portrait: ME,
    });
    // Not knowing who was picked leaves the banner its icon.
    expect(zombieBanner(zombie({ mode: "nemesis", modeAt: 0 }), [], ME, nameOf, 0)).not.toHaveProperty("portrait");
    // Other modes keep the two sides' colours.
    expect(zombieBanner(zombie({ mode: "infection", modeAt: 0, picked: 3 }), [], ME, nameOf, 0)).not.toHaveProperty(
      "portrait",
    );
  });

  it("colours each role: nemesis red and survivor gold apart from zombie green and human blue", () => {
    expect((["none", "human", "zombie", "first", "nemesis", "survivor"] as const).map(roleTone)).toEqual([
      "h",
      "h",
      "z",
      "z",
      "nemesis",
      "survivor",
    ]);
  });

  it("names who the mode picked, and tells us when it's us", () => {
    const start = { mode: "infection" as const, modeAt: 1000, role: "first" as const, health: 3600, maxHealth: 3600 };
    expect(zombieBanner(zombie({ ...start, picked: ME }), [], ME, nameOf, 2000)).toMatchObject({
      tone: "z",
      icon: "zombie",
      title: "YOU'RE THE FIRST ZOMBIE",
      sub: "3,600 health. Hit humans to infect them.",
      until: 1000 + BANNER_MS,
    });
    expect(zombieBanner(zombie({ ...start, role: "human", picked: 3 }), [], ME, nameOf, 2000)).toMatchObject({
      title: "THE INFECTION BEGINS",
      sub: "Ghost is the first zombie. Keep your distance.",
    });
    expect(zombieBanner(zombie({ mode: "survivor", modeAt: 0, picked: 7 }), [], ME, nameOf, 0)?.sub).toBe(
      "Moss is the survivor. Everyone else is a zombie.",
    );
    expect(
      zombieBanner(zombie({ mode: "nemesis", modeAt: 0, picked: ME, maxHealth: 12000 }), [], ME, nameOf, 0)?.title,
    ).toBe("YOU'RE THE NEMESIS");
    expect(zombieBanner(zombie({ mode: "plague", modeAt: 0 }), [], ME, nameOf, 0)?.title).toBe("PLAGUE");
    // A mode Frag16 Server doesn't know gets no banner, and every banner goes after its time.
    expect(zombieBanner(zombie({ mode: "other", modeAt: 0 }), [], ME, nameOf, 0)).toBeNull();
    expect(zombieBanner(zombie({ ...start, picked: ME }), [], ME, nameOf, 1000 + BANNER_MS)).toBeNull();
  });

  it("tells us who infected us, over the mode's banner", () => {
    const z = zombie({ mode: "multi", modeAt: 1000, role: "zombie" });
    const kills: Kill[] = [{ killer: 3, victim: ME, weapon: "infection", headshot: false, at: 1500 }];
    expect(zombieBanner(z, kills, ME, nameOf, 2000)).toMatchObject({
      tone: "z",
      icon: "virus",
      title: "YOU'RE INFECTED",
      sub: "Ghost got you. Hit the remaining humans.",
      until: 1500 + BANNER_MS,
    });
    // Someone else's infection, or a kill, isn't ours.
    expect(zombieBanner(z, [{ ...kills[0]!, victim: 7 }], ME, nameOf, 2000)?.title).toBe("MULTIPLE INFECTION");
    expect(zombieBanner(z, [{ ...kills[0]!, weapon: "knife" }], ME, nameOf, 2000)?.title).toBe("MULTIPLE INFECTION");
  });

  it("names the winner first, until the next round's count starts", () => {
    const kills: Kill[] = [{ killer: 3, victim: ME, weapon: "infection", headshot: false, at: 1000 }];
    const won = zombie({ winner: "zombies", winnerAt: 1000, mode: "infection", modeAt: 0 });
    expect(zombieBanner(won, kills, ME, nameOf, 1200)).toMatchObject({
      tone: "z",
      title: "ZOMBIES WIN",
      until: 1000 + WINNER_MS,
    });
    expect(zombieBanner(zombie({ winner: "humans", winnerAt: 0, humans: 1 }), [], ME, nameOf, 0)?.sub).toBe(
      "Not a zombie left standing. 1 human made it.",
    );
    expect(zombieBanner(zombie({ winner: "no one", winnerAt: 0 }), [], ME, nameOf, 0)).toMatchObject({
      tone: "warn",
      title: "NO ONE WINS",
    });
    expect(zombieBanner({ ...won, countdown: 9, mode: null }, [], ME, nameOf, 1200)?.title).toBe(
      "SECONDS TO INFECTION",
    );
    expect(zombieBanner(won, [], ME, nameOf, 1000 + WINNER_MS)).toBeNull();
  });
});

describe("HUD preview moments", () => {
  const banner = (moment: Moment) => {
    const s = previewState(moment, 100_000);
    return s.zombie
      ? zombieBanner(s.zombie, s.kills, PREVIEW_ME, (i) => PREVIEW_PLAYERS.find((p) => p.index === i)?.name, 100_000)
          ?.title
      : undefined;
  };

  it("brings the HUD to each moment it names", () => {
    expect(previewState("classic", 0).zombie).toBeNull();
    expect(previewState("bomb", 100_000).hud).toMatchObject({
      bomb: "planted",
      plantedAt: 100_000,
      bombEndsAt: 145_000,
    });
    expect(previewState("dead", 100_000).spectator).toMatchObject({ mode: 4, target: 7, health: { 7: 64 } });
    expect(previewState("deadWar3", 100_000).spectator.war3[7]).toMatchObject({ race: 4, level: 6 });
    expect(previewState("chat", 100_000)).toMatchObject({ war3: { race: 1, level: 3 }, chat: { length: 5 } });
    expect(previewState("radio", 100_000).menu).toMatchObject({
      kind: "text",
      radio: "C",
      menu: { items: { length: 10 } },
    });
    // Each announcer moment shows the announcement it names, as the plugin's text reads.
    expect(previewState("multiKill", 100_000).announcement).toMatchObject({
      at: 100_000,
      shout: { kind: "streak", tier: 1 },
    });
    expect(previewState("holyShit", 100_000).announcement?.shout).toMatchObject({ kind: "streak", tier: 10 });
    expect(previewState("headshot", 100_000).announcement?.shout.kind).toBe("headshot");
    expect(previewState("knife", 100_000).announcement?.shout.kind).toBe("knife");
    expect(previewState("lastStanding", 100_000).announcement?.shout.kind).toBe("last");
    expect(previewState("duel", 100_000).announcement?.shout).toMatchObject({ kind: "duel", ctHp: 42 });
    expect(previewState("classic", 100_000).announcement).toBeNull();
    expect(previewState("bomb", 100_000).announcement?.shout).toEqual({ kind: "bomb" });
    expect(previewState("roundEnd", 100_000).roundEnd).toMatchObject({
      result: { winner: "T" },
      stats: { best: { name: "Ghost" }, damage: { name: "Moss" } },
    });
    // A streak and the round's end together, as when the last kill ends the round.
    const defused = previewState("roundDefused", 100_000);
    expect([defused.announcement?.shout.kind, defused.roundEnd?.result?.reason]).toEqual(["streak", "Bomb defused"]);
    expect(previewState("classic", 100_000).roundEnd).toBeNull();
    expect(banner("countdown")).toBe("SECONDS TO INFECTION");
    expect(banner("human")).toBeUndefined();
    expect(previewState("human", 100_000).kills).toHaveLength(2);
    expect(banner("first")).toBe("YOU'RE THE FIRST ZOMBIE");
    expect(banner("infected")).toBe("YOU'RE INFECTED");
    expect(banner("nemesis")).toBe("NEMESIS");
    expect(banner("meNemesis")).toBe("YOU'RE THE NEMESIS");
    expect(banner("survivor")).toBe("SURVIVOR");
    expect(banner("zombiesWin")).toBe("ZOMBIES WIN");
    expect(banner("humansWin")).toBe("HUMANS WIN");
    expect(previewState("zombieWatch", 100_000).zombie?.watched).toMatchObject({ player: 7, role: "zombie" });
    // Each menu moment opens the ZP menu it names, read as a shop.
    const shopKind = (moment: Moment) => {
      const menu = previewState(moment, 100_000).menu;
      return menu?.kind === "text" ? zombieShop(menu.text, menu.menu)?.kind : undefined;
    };
    expect((["shopMain", "shopItems", "shopClasses", "shopWeapons"] as const).map(shopKind)).toEqual([
      "main",
      "items",
      "zombieClass",
      "weapons",
    ]);
    expect(isMoment("first")).toBe(true);
    expect(isMoment("toString")).toBe(false);
  });
});
