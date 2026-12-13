// Made-up moments of a match for the HUD preview (/dev/hud): the server messages that bring the HUD to each one,
// so the HUD can be looked at in every state without a game running. Pure, so each moment is tested.
import type { PlayerInfo } from "../engine/players";
import { apply, initialState, type MatchState } from "./state";
import { SLOTS } from "./zombie";

type Message = Parameters<typeof apply>[1];

export const PREVIEW_ME = 5;
export const PREVIEW_PLAYERS: PlayerInfo[] = [
  { index: 3, name: "Ghost", ping: 40, loss: 0, me: false, spectator: false, model: "zombie_source" },
  { index: PREVIEW_ME, name: "Rook", ping: 25, loss: 0, me: true, spectator: false, model: "gsg9" },
  { index: 7, name: "Moss", ping: 60, loss: 0, me: false, spectator: false, model: "sas" },
  { index: 8, name: "Viper", ping: 35, loss: 0, me: false, spectator: false, model: "leet" },
];

export const MOMENTS = {
  classic: "Classic round",
  countdown: "Zombie: countdown",
  human: "Zombie: human, mid-round",
  first: "Zombie: you're the first zombie",
  infected: "Zombie: you were infected",
  nemesis: "Zombie: someone is the nemesis",
  meNemesis: "Zombie: you're the nemesis",
  survivor: "Zombie: someone is the survivor",
  zombiesWin: "Zombie: zombies win",
  humansWin: "Zombie: humans win",
} as const;
export type Moment = keyof typeof MOMENTS;

const team = (player: number, t: "T" | "CT"): Message => ({ name: "TeamInfo", data: { player, team: t } });
const slot = (index: number, value: number): Message => ({ name: "StatusValue", data: { index, value } });
const infect = (killer: number, victim: number): Message => ({ name: "DeathMsg", data: { killer, victim, headshot: false, weapon: "infection" } });

type Zp = { role: number; health: number; max: number; zombies: number; humans: number; countdown?: number; mode?: number; winner?: number; picked?: number };
const zp = (z: Zp): Message[] => [
  slot(SLOTS.role, z.role), slot(SLOTS.health, z.health), slot(SLOTS.maxHealth, z.max), slot(SLOTS.zombies, z.zombies),
  slot(SLOTS.humans, z.humans), slot(SLOTS.countdown, z.countdown ?? 0), slot(SLOTS.winner, z.winner ?? 0), slot(SLOTS.ammoPacks, 27),
  slot(SLOTS.picked, z.picked ?? 0),
];

/** Each moment as [messages long past, messages just now]: the mode started a while ago, or just now. */
function script(moment: Moment): [Message[], Message[]] {
  const base: Message[] = [
    team(3, "T"), team(7, "CT"), team(8, "CT"),
    { name: "TeamScore", data: { team: "T", score: 3 } }, { name: "TeamScore", data: { team: "CT", score: 2 } },
    { name: "RoundTime", data: { seconds: 112 } }, { name: "Health", data: { health: 100 } }, { name: "Battery", data: { armor: 100 } },
    { name: "Money", data: { money: 3250 } },
  ];
  const human = team(PREVIEW_ME, "CT");
  const zombie = team(PREVIEW_ME, "T");
  switch (moment) {
    case "classic":
      return [[...base, human, { name: "StatusIcon", data: { status: 1, icon: "buyzone" } }], []];
    case "countdown":
      return [[...base, human, ...zp({ role: 1, health: 100, max: 100, zombies: 0, humans: 10, countdown: 8 })], []];
    case "human":
      return [[...base, human, slot(SLOTS.mode, 1), ...zp({ role: 1, health: 76, max: 100, zombies: 4, humans: 6 })], [infect(3, 8), infect(3, 7)]];
    case "first":
      return [[...base, zombie], [slot(SLOTS.mode, 1), ...zp({ role: 3, health: 3600, max: 3600, zombies: 1, humans: 9, picked: PREVIEW_ME })]];
    case "infected":
      return [[...base, zombie, slot(SLOTS.mode, 1), ...zp({ role: 2, health: 1800, max: 1800, zombies: 5, humans: 5 })], [infect(3, PREVIEW_ME), infect(8, 7)]];
    case "nemesis":
      return [[...base, human], [slot(SLOTS.mode, 4), ...zp({ role: 1, health: 100, max: 100, zombies: 1, humans: 9, picked: 3 })]];
    case "meNemesis":
      return [[...base, zombie], [slot(SLOTS.mode, 4), ...zp({ role: 4, health: 12000, max: 12000, zombies: 1, humans: 9, picked: PREVIEW_ME })]];
    case "survivor":
      return [[...base, zombie], [slot(SLOTS.mode, 5), ...zp({ role: 2, health: 1800, max: 1800, zombies: 9, humans: 1, picked: 7 })]];
    case "zombiesWin":
      return [[...base, zombie, slot(SLOTS.mode, 1)], [...zp({ role: 2, health: 1210, max: 1800, zombies: 10, humans: 0, winner: 1 })]];
    case "humansWin":
      return [[...base, human, slot(SLOTS.mode, 1)], [...zp({ role: 1, health: 54, max: 100, zombies: 0, humans: 3, winner: 2 })]];
  }
}

/** The match state at `now` for a moment. */
export function previewState(moment: Moment, now: number): MatchState {
  const [past, recent] = script(moment);
  const state = past.reduce((s, m) => apply(s, m, now - 60_000), initialState());
  return recent.reduce((s, m) => apply(s, m, now), state);
}

export const isMoment = (value: string | undefined): value is Moment => value !== undefined && Object.hasOwn(MOMENTS, value);
