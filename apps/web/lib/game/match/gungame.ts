// GunGame, as Frag16 Server's plugin (apps/server/native/plugins/frag16_gungame.sma) sends it: the player's level and
// kills on it, the level's weapon and the next, the leader and the winner, as StatusValue slots 45 to 53. CS clients
// ignore slots from 8 up. The HUD shows a level card where the money was, the leader in the strip, and under the clock
// a level gained or lost, a player reaching the knife and the winner (design/hud-game-modes.html, option B). Pure, so
// it is unit tested.

/** The plugin's slots, as frag16_gungame.sma numbers them. */
export const GUNGAME_SLOTS = {
  level: 45,
  levels: 46,
  kills: 47,
  need: 48,
  weapon: 49,
  next: 50,
  leader: 51,
  leaderLevel: 52,
  winner: 53,
} as const;

export const isGunGameSlot = (index: number): boolean => index >= GUNGAME_SLOTS.level && index <= GUNGAME_SLOTS.winner;

/** A ladder weapon: its name on the card, and the kill feed's name for it, which finds the game's picture. */
export type LadderWeapon = { name: string; feed: string };

/** The weapons by the game's ids (CSW_*), which the plugin sends. */
const WEAPONS: Readonly<Record<number, LadderWeapon>> = {
  1: { name: "P228", feed: "p228" },
  3: { name: "Scout", feed: "scout" },
  4: { name: "HE grenade", feed: "grenade" },
  5: { name: "XM1014", feed: "xm1014" },
  7: { name: "MAC-10", feed: "mac10" },
  8: { name: "AUG", feed: "aug" },
  10: { name: "Dual Elites", feed: "elite" },
  11: { name: "Five-SeveN", feed: "fiveseven" },
  12: { name: "UMP45", feed: "ump45" },
  13: { name: "SG 550", feed: "sg550" },
  14: { name: "Galil", feed: "galil" },
  15: { name: "FAMAS", feed: "famas" },
  16: { name: "USP", feed: "usp" },
  17: { name: "Glock", feed: "glock18" },
  18: { name: "AWP", feed: "awp" },
  19: { name: "MP5", feed: "mp5navy" },
  20: { name: "M249", feed: "m249" },
  21: { name: "M3", feed: "m3" },
  22: { name: "M4A1", feed: "m4a1" },
  23: { name: "TMP", feed: "tmp" },
  24: { name: "G3SG1", feed: "g3sg1" },
  26: { name: "Desert Eagle", feed: "deagle" },
  27: { name: "SG 552", feed: "sg552" },
  28: { name: "AK-47", feed: "ak47" },
  29: { name: "Knife", feed: "knife" },
  30: { name: "P90", feed: "p90" },
};

export const ladderWeapon = (id: number): LadderWeapon | null => WEAPONS[id] ?? null;

/** Something worth a moment under the clock, numbered so each shows afresh. */
export type GunGamePop = { id: number; at: number } & (
  | { kind: "up" | "down"; level: number }
  | { kind: "knife" | "winner"; player: number }
);

export type GunGame = {
  /** 1 to `levels`; 0 before our first spawn. */
  level: number;
  levels: number;
  kills: number;
  need: number;
  /** The level's weapon and the next one's, by the game's ids; 0 for none. */
  weapon: number;
  next: number;
  /** The leader's player index; null for no one. */
  leader: number | null;
  leaderLevel: number;
  /** The race's winner while the plugin shows it, before the next race. */
  winner: number | null;
  pop: GunGamePop | null;
};

export const initialGunGame = (): GunGame => ({
  level: 0,
  // Older plugins send the ladder length only once, often before team selection. Use Frag16's
  // standard ladder until the server supplies its own count. Level zero still hides the card.
  levels: 23,
  kills: 0,
  need: 0,
  weapon: 0,
  next: 0,
  leader: null,
  leaderLevel: 0,
  winner: null,
  pop: null,
});

/** How long a pop shows under the clock. */
export const POP_MS = 3500;

/** One plugin slot into the state; the same object when nothing changed. */
export function applyGunGameSlot(gunGame: GunGame | null, index: number, value: number, now: number): GunGame {
  const before = gunGame ?? initialGunGame();
  // The plugin sends 0 to 32767 in a short.
  const n = value & 0xffff;
  const pop = (fields: { kind: "up" | "down"; level: number } | { kind: "knife" | "winner"; player: number }) => ({
    pop: { id: (before.pop?.id ?? 0) + 1, at: now, ...fields } as GunGamePop,
  });
  let change: Partial<GunGame>;
  switch (index) {
    case GUNGAME_SLOTS.level:
      // A new race (the winner still showing) and our first spawn start without a pop.
      change =
        n === before.level
          ? {}
          : before.level >= 1 && before.winner === null && n >= 1
            ? { level: n, ...pop({ kind: n > before.level ? "up" : "down", level: n }) }
            : { level: n };
      break;
    case GUNGAME_SLOTS.levels:
      change = n > 0 ? { levels: n } : {};
      break;
    case GUNGAME_SLOTS.kills:
      change = { kills: n };
      break;
    case GUNGAME_SLOTS.need:
      change = { need: n };
      break;
    case GUNGAME_SLOTS.weapon:
      change = { weapon: n };
      break;
    case GUNGAME_SLOTS.next:
      change = { next: n };
      break;
    case GUNGAME_SLOTS.leader:
      change = { leader: n === 0 ? null : n };
      break;
    case GUNGAME_SLOTS.leaderLevel: {
      // The leader (sent just before) reaching the last level: the knife.
      const knife = n !== before.leaderLevel && n >= 1 && n === before.levels && before.leader !== null;
      change = knife ? { leaderLevel: n, ...pop({ kind: "knife", player: before.leader! }) } : { leaderLevel: n };
      break;
    }
    case GUNGAME_SLOTS.winner: {
      const winner = n === 0 ? null : n;
      change =
        winner === before.winner
          ? {}
          : winner === null
            ? { winner }
            : { winner, ...pop({ kind: "winner", player: winner }) };
      break;
    }
    default:
      return before;
  }
  const after = { ...before, ...change };
  return gunGame && (Object.keys(change) as (keyof GunGame)[]).every((k) => before[k] === after[k]) ? gunGame : after;
}

/** The level card (design option B): where we are on the ladder and what it takes to move on. */
export type LevelCard = {
  level: number;
  levels: number;
  weapon: LadderWeapon | null;
  /** A pip per kill the level needs, the first `kills` of them lit. */
  kills: number;
  need: number;
  /** What the next kill does, in words. */
  goal: string;
  next: LadderWeapon | null;
  /** How far up the whole ladder, 0 to 1. */
  progress: number;
};

/** Null before our first spawn. */
export function levelCard(gunGame: GunGame | null): LevelCard | null {
  if (!gunGame || gunGame.level < 1 || gunGame.levels < 1) return null;
  const { level, levels, kills, need } = gunGame;
  const left = Math.max(0, need - kills);
  const goal =
    level === levels
      ? "A knife kill wins"
      : `${left} more kill${left === 1 ? "" : "s"} to level up${level === levels - 1 ? " to the knife" : ""}`;
  return {
    level,
    levels,
    weapon: ladderWeapon(gunGame.weapon),
    kills: Math.min(kills, need),
    need,
    goal,
    next: ladderWeapon(gunGame.next),
    progress: Math.min(1, (level - 1 + (need > 0 ? Math.min(kills, need) / need : 0)) / levels),
  };
}

/** The pop showing at `now`, in words; `nameOf` names a player, `me` is our index. */
export function popText(
  gunGame: GunGame | null,
  now: number,
  me: number | null,
  nameOf: (index: number) => string | undefined,
): { tone: "up" | "down" | "knife" | "winner"; title: string; detail: string } | null {
  const pop = gunGame?.pop;
  if (!gunGame || !pop || now - pop.at >= POP_MS) return null;
  const who = (player: number) => (player === me ? "You" : (nameOf(player) ?? "A player"));
  switch (pop.kind) {
    case "up":
      return {
        tone: "up",
        title: `Level ${pop.level}`,
        detail: ladderWeapon(gunGame.weapon)?.name ?? "",
      };
    case "down":
      return { tone: "down", title: "Level stolen", detail: `Back to level ${pop.level}` };
    case "knife":
      return {
        tone: "knife",
        title: pop.player === me ? "You're on the knife!" : `${who(pop.player)} is on the knife!`,
        detail: "A knife kill wins",
      };
    case "winner":
      return {
        tone: "winner",
        title: pop.player === me ? "You win the race!" : `${who(pop.player)} wins the race!`,
        detail: "A new race starts in a moment",
      };
  }
}
