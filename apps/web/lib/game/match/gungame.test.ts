import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { replacedByUs } from "./attach";
import {
  applyGunGameSlot,
  type GunGame,
  GUNGAME_SLOTS,
  initialGunGame,
  isGunGameSlot,
  ladderWeapon,
  levelCard,
  POP_MS,
  popText,
} from "./gungame";
import { apply, initialState } from "./state";
import { MatchStore } from "./store";

const plugins = join(import.meta.dirname, "../../../../server/native/plugins");
const rules = readFileSync(join(plugins, "gungame.inc"), "utf8");
const plugin = readFileSync(join(plugins, "frag16_gungame.sma"), "utf8");

/** The ladder's classnames, as gungame.inc lists them. */
const ladder = [...(/GG_LADDER\[\]\[\] = \{([^}]*)\}/.exec(rules)?.[1] ?? "").matchAll(/"(weapon_\w+)"/g)].map(
  (m) => m[1]!,
);

/** Slots one after another, as the plugin sends them. */
const send = (gunGame: GunGame | null, slots: [number, number][], now = 0) =>
  slots.reduce<GunGame | null>((g, [index, value]) => applyGunGameSlot(g, index, value, now), gunGame)!;

/** A player on `level` of 23 with `kills` of 2, after their first spawn. */
const on = (level: number, kills = 0): GunGame => ({
  ...initialGunGame(),
  level,
  levels: 23,
  kills,
  need: level >= 22 ? 1 : 2,
  weapon: 17,
  next: 16,
});

describe("GunGame's slots", () => {
  it("are numbered as the plugin numbers them, and kept from the game", () => {
    expect(plugin).toMatch(/SLOT_LEVEL = 45,/);
    const order = [...plugin.matchAll(/^\tSLOT_(\w+)/gm)].map((m) => m[1]);
    expect(order).toEqual([
      "LEVEL",
      "LEVELS",
      "KILLS",
      "NEED",
      "WEAPON",
      "NEXT",
      "LEADER",
      "LEADER_LEVEL",
      "WINNER",
      "END",
    ]);
    expect(Object.values(GUNGAME_SLOTS)).toEqual([45, 46, 47, 48, 49, 50, 51, 52, 53]);
    const store = new MatchStore();
    for (const index of Object.values(GUNGAME_SLOTS)) {
      expect(isGunGameSlot(index)).toBe(true);
      expect(replacedByUs(store, "StatusValue", Uint8Array.of(index, 1, 0))).toBe(true);
    }
    expect(isGunGameSlot(44) || isGunGameSlot(54)).toBe(false);
  });

  it("names every weapon on the plugin's ladder, with the kill feed's name for its picture", () => {
    expect(ladder).toHaveLength(initialGunGame().levels);
    const feeds = new Map<string, string>();
    for (let id = 1; id <= 30; id++) {
      const weapon = ladderWeapon(id);
      if (weapon) feeds.set(weapon.feed, weapon.name);
    }
    for (const classname of ladder) {
      // As gg_kill_name names it: DeathMsg says "grenade" for the HE grenade.
      const feed = classname === "weapon_hegrenade" ? "grenade" : classname.slice("weapon_".length);
      expect(feeds.get(feed), classname).toBeTruthy();
    }
    expect(ladderWeapon(0)).toBeNull();
    expect(ladderWeapon(6)).toBeNull(); // The bomb is no one's level.
  });

  it("come into the match state, which stays the same when nothing changes", () => {
    let state = initialState();
    expect(state.gunGame).toBeNull();
    state = apply(state, { name: "StatusValue", data: { index: GUNGAME_SLOTS.levels, value: 23 } }, 0);
    expect(state.gunGame?.levels).toBe(23);
    const same = apply(state, { name: "StatusValue", data: { index: GUNGAME_SLOTS.levels, value: 23 } }, 5);
    expect(same).toBe(state);
  });
});

describe("GunGame's moments under the clock", () => {
  it("shows none for the first spawn", () => {
    const g = send(null, [
      [GUNGAME_SLOTS.levels, 23],
      [GUNGAME_SLOTS.level, 1],
    ]);
    expect(g.level).toBe(1);
    expect(g.pop).toBeNull();
  });

  it("shows a level gained, and one stolen", () => {
    const up = send(on(3), [[GUNGAME_SLOTS.level, 4]], 100);
    expect(up.pop).toMatchObject({ kind: "up", level: 4, at: 100, id: 1 });
    const down = send(up, [[GUNGAME_SLOTS.level, 3]], 200);
    expect(down.pop).toMatchObject({ kind: "down", level: 3, id: 2 });
  });

  it("shows a player reaching the knife once, when the leader gets there", () => {
    const g = send(on(10), [
      [GUNGAME_SLOTS.leader, 7],
      [GUNGAME_SLOTS.leaderLevel, 22],
    ]);
    expect(g.pop).toBeNull();
    const knife = send(g, [[GUNGAME_SLOTS.leaderLevel, 23]], 50);
    expect(knife.pop).toMatchObject({ kind: "knife", player: 7 });
    expect(send(knife, [[GUNGAME_SLOTS.leaderLevel, 23]], 60)).toBe(knife);
  });

  it("shows the winner, and starts the next race without a moment", () => {
    const won = send(on(23), [[GUNGAME_SLOTS.winner, 5]], 10);
    expect(won.pop).toMatchObject({ kind: "winner", player: 5 });
    const race = send(won, [[GUNGAME_SLOTS.level, 1]], 20);
    expect(race.pop).toBe(won.pop);
    const over = send(race, [[GUNGAME_SLOTS.winner, 0]], 30);
    expect(over.winner).toBeNull();
    expect(over.pop).toBe(won.pop);
  });

  it("puts them in words while they show", () => {
    const names: Record<number, string> = { 7: "Rook" };
    const nameOf = (i: number) => names[i];
    const up = send(on(3), [[GUNGAME_SLOTS.level, 4]], 0);
    expect(popText(up, 0, 1, nameOf)).toEqual({ tone: "up", title: "Level 4", detail: "Glock" });
    expect(popText(up, POP_MS, 1, nameOf)).toBeNull();
    const down = send(up, [[GUNGAME_SLOTS.level, 3]], 0);
    expect(popText(down, 0, 1, nameOf)).toMatchObject({ tone: "down", detail: "Back to level 3" });
    const knife = send(on(10), [
      [GUNGAME_SLOTS.leader, 7],
      [GUNGAME_SLOTS.leaderLevel, 23],
    ]);
    expect(popText(knife, 0, 1, nameOf)?.title).toBe("Rook is on the knife!");
    expect(popText(knife, 0, 7, nameOf)?.title).toBe("You're on the knife!");
    const won = send(on(23), [[GUNGAME_SLOTS.winner, 9]]);
    expect(popText(won, 0, 1, nameOf)?.title).toBe("A player wins the race!");
    expect(popText(won, 0, 9, nameOf)?.title).toBe("You win the race!");
    expect(popText(null, 0, 1, nameOf)).toBeNull();
  });
});

describe("GunGame's level card", () => {
  it("shows nothing before the first spawn", () => {
    expect(levelCard(null)).toBeNull();
    expect(levelCard(initialGunGame())).toBeNull();
  });

  it("recovers from missing the pre-spawn ladder length on a server that sends only changes", () => {
    const store = new MatchStore();
    const slot = (index: number, value: number) => store.dispatch({ name: "StatusValue", data: { index, value } });
    slot(GUNGAME_SLOTS.level, 1);
    slot(GUNGAME_SLOTS.need, 2);
    slot(GUNGAME_SLOTS.weapon, 17);
    slot(GUNGAME_SLOTS.next, 16);
    expect(levelCard(store.get().gunGame)).toEqual(levelCard(on(1)));
    slot(GUNGAME_SLOTS.levels, 25);
    slot(GUNGAME_SLOTS.levels, 0);
    expect(levelCard(store.get().gunGame)?.levels).toBe(25);
  });

  it("shows the level, its weapon, the kills and what the next one does", () => {
    expect(levelCard(on(1, 1))).toEqual({
      level: 1,
      levels: 23,
      weapon: { name: "Glock", feed: "glock18" },
      kills: 1,
      need: 2,
      goal: "1 more kill to level up",
      next: { name: "USP", feed: "usp" },
      progress: 0.5 / 23,
    });
    expect(levelCard(on(5))?.goal).toBe("2 more kills to level up");
  });

  it("says when the next level is the knife, and what the knife does", () => {
    expect(levelCard(on(22))?.goal).toBe("1 more kill to level up to the knife");
    const last = levelCard({ ...on(23), weapon: 29, next: 0 });
    expect(last?.goal).toBe("A knife kill wins");
    expect(last?.next).toBeNull();
    expect(last?.progress).toBe(22 / 23);
  });
});
