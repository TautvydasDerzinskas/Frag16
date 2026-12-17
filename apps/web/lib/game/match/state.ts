// The match as the in-game screens show it, built from the server's HUD messages by a pure reducer. Each part of
// the state is replaced only when it changes, so a screen re-renders only for its own part.
import { type Admin, type AdminLists, applyAdminSlot, applyBadgeSlot, isAdminSlot, isBadgeSlot } from "./admin";
import type { RotationNotice } from "./rotation";
import type { Announcement } from "./announce";
import { ROUND_END_JOIN_MS, type RoundResult, type RoundStats } from "./roundEnd";
import { CHAT_KEPT, type ChatDraft, type ChatLine } from "./chat";
import { type Decoded, type MessageName, type TeamName } from "./messages";
import { type GameMenu, gameMenu, nativeMenu, parseTextMenu, type RadioMenu, radioMenu, type TextMenu } from "./menu";
import { parseWar3, ULTIMATE_ICONS, type War3Alert, type War3Award, type War3Status, type War3Xp } from "./war3";
import { applyWar3Score, isWar3Score, type War3Roster } from "./war3Scores";
import { applyVoteKickSlot, isVoteKickSlot, type VoteKick } from "./voteKick";
import type { Kill } from "./killFeed";
import type { Notice } from "./notices";
import { EMPTY_RADAR, type Radar, withBlast, withBomb, withMark, withoutMark } from "./radar";
import { FREEZE_MAX_MS } from "./radarTv";
import { applySlot, isInfection, isZombieSlot, type Zombie } from "./zombie";
import { applyGunGameSlot, type GunGame, isGunGameSlot } from "./gungame";
import { applyGunGameScore, isGunGameScore, type GunGameRoster } from "./gungameScores";
import { applyCsdmSlot, type Csdm, isCsdmSlot } from "./csdm";
import { type ProgressBar, withBarTime } from "./keypad";

export type Player = { team: TeamName; frags: number; deaths: number; dead: boolean; bomb: boolean; vip: boolean };

// frag16_warmup.sma sends seconds left, then -1 at the first live freeze time.
export const WARMUP_SLOT = 138;

export type Hud = {
  health: number;
  armor: number;
  helmet: boolean;
  money: number;
  weapon: number;
  nightVision: "none" | "off" | "on";
  /** -1 for weapons without a clip. */
  clip: number;
  reserve: number;
  /** When the round clock reaches zero (ms, Date.now() based); null before the first round. */
  roundEndsAt: number | null;
  warmupSeconds: number | null;
  bomb: "none" | "carrying" | "in-zone" | "planted";
  /** When the bomb was planted (ms), while it is. */
  plantedAt: number | null;
  /** When the planted bomb explodes (ms), on servers that send its fuse (see BOMB_FUSE_WINDOW_MS); null elsewhere. */
  bombEndsAt: number | null;
  buyZone: boolean;
  /** The game said buying is over when we tried (notices.ts): the BUY flag is struck through until the next round. */
  buyClosed: boolean;
  defuser: boolean;
  /** War3FT shows the icon of a ready ultimate. */
  ultimate: boolean;
};

export type Menu =
  | { kind: "game"; screen: GameMenu; keys: number; source: "text" | "vgui"; menu?: number }
  /** `text` is the menu as sent, colour codes and all, for menus read more closely (Zombie Plague's, zombieShop.ts). */
  | {
      kind: "text";
      menu: TextMenu;
      text: string;
      keys: number;
      closesAt: number | null;
      /** One of the game's radio menus. */ radio?: RadioMenu;
    };

export type MatchState = {
  hud: Hud;
  /** By player index (1–32). */
  players: Readonly<Record<number, Player>>;
  teams: Readonly<Record<"T" | "CT", number>>;
  menu: Menu | null;
  /** The client's current inventory, indexed by CSW id. */
  weaponBits: number;
  /** Weapon id to ammo type, and ammo type to rounds carried (for the reserve count). */
  ammo: { byWeapon: Readonly<Record<number, number>>; count: Readonly<Record<number, number>> };
  /** Text of a menu that arrives in parts (ShowMenu with "more"). */
  pendingMenu: string;
  /** The status bar: its text by line, and the values the text refers to (see statusBar.ts). */
  status: { lines: Readonly<Record<number, string>>; values: Readonly<Record<number, number>> };
  /**
   * War3FT's race, level, XP and items, from its status line. Kept apart from the line itself: CS's target ID uses
   * the same line, and pointing at someone mustn't hide the race.
   */
  war3: War3Status | null;
  /** Public War3FT roster for TAB, null until this server sends it. */
  war3Roster: War3Roster | null;
  /** XP War3FT just gave or took, and a level gained, for the pop-up beside its panel (withXpGain); null before any. */
  xpGain: XpGain | null;
  /** A TV cut-in on our portrait. Keep it separate so simultaneous XP still adds up. */
  war3Alert: { at: number; alert: War3Alert } | null;
  /** Zombie Plague, from Frag16 Server's bridge (see zombie.ts); null on servers without it. */
  zombie: Zombie | null;
  /** Whether we may start a vote kick, from Frag16 Server's vote kick plugin (see voteKick.ts); null on servers without it. */
  voteKick: VoteKick | null;
  rotation: RotationNotice | null;
  /** Our role and the admin command bar's lists, from Frag16 Server's admin plugin (see admin.ts); null on servers without it. */
  admin: Admin | null;
  /** One public shield bit per player slot, starting at slot 1. */
  adminBadges: number;
  /** Our level, the leader and the winner, from Frag16 Server's GunGame (see gungame.ts); null on other servers. */
  gunGame: GunGame | null;
  /** Public standings, separate so a rival changing level doesn't redraw our card. */
  gunGameRoster: GunGameRoster;
  /** Our spawns, protection and the wait to come back, from Frag16 Server's CSDM (see csdm.ts); null on other servers. */
  csdm: Csdm | null;
  /** The latest deaths and infections, oldest first, for the kill feed. */
  kills: readonly Kill[];
  /** The camera of a dead player or a spectator. */
  spectator: Spectator;
  /** The latest chat and radio lines, oldest first (chat.ts). */
  chat: readonly ChatLine[];
  /** Ultimate Sounds' latest announcement (announce.ts), numbered so a repeat shows afresh; null before the first. */
  announcement: { id: number; at: number; shout: Announcement } | null;
  /** The last round's end (roundEnd.ts): who won, and StatsX's awards and team numbers, each when they came. */
  roundEnd: RoundEnd | null;
  /** The game's latest centre notice in our words (notices.ts), numbered so a repeat shows afresh; null before any. */
  notice: { id: number; at: number; notice: Notice } | null;
  /** Teammates' positions and the bomb's, as the server sends them for the radar (radar.ts). */
  radar: Radar;
  /** The game's progress bar, the keypad's (keypad.ts): planting, defusing or a plugin's wait; null before any. */
  progressBar: ProgressBar | null;
};

export type RoundEnd = {
  id: number;
  at: number;
  result: RoundResult | null;
  stats: RoundStats | null;
  /** When the next round went live (its freeze time over), which turns the radar's TV off (radarTv.ts). */
  live?: number;
};

/**
 * XP gained (or lost) in one go: a kill and its headshot come a moment apart and show as one sum with both reasons.
 * `id` changes with every part, so the pop-up shows afresh; `at` is when the last part came.
 */
export type XpGain = { id: number; at: number; xp: number; reasons: readonly string[]; levelUp: boolean };
/** Parts this close to the last one join it. */
export const XP_JOIN_MS = 1500;
/** How long the pop-up shows after the last part. */
export const XP_SHOW_MS = 3200;

export type Spectator = {
  /** The observer mode (SPEC in engine/spectator.ts); 0 while playing. Read from the client, see `watch`. */
  mode: number;
  /** The player watched; 0 for none. */
  target: number;
  /** The health the server last reported of each player watched, by index. */
  health: Readonly<Record<number, number>>;
  /** War3FT's race, level, XP and items of each player watched, by index, from its note on them. */
  war3: Readonly<Record<number, War3Status>>;
};

/** Deaths kept for the feed; it shows the last few of them. */
const KILLS_KEPT = 8;

export const initialState = (): MatchState => ({
  hud: {
    health: 100,
    armor: 0,
    helmet: false,
    money: 0,
    weapon: 0,
    nightVision: "none",
    clip: -1,
    reserve: 0,
    roundEndsAt: null,
    warmupSeconds: null,
    bomb: "none",
    plantedAt: null,
    bombEndsAt: null,
    buyZone: false,
    buyClosed: false,
    defuser: false,
    ultimate: false,
  },
  players: {},
  teams: { T: 0, CT: 0 },
  menu: null,
  weaponBits: 0,
  ammo: { byWeapon: {}, count: {} },
  pendingMenu: "",
  status: { lines: {}, values: {} },
  war3: null,
  war3Roster: null,
  xpGain: null,
  war3Alert: null,
  zombie: null,
  voteKick: null,
  rotation: null,
  admin: null,
  adminBadges: 0,
  gunGame: null,
  gunGameRoster: {},
  csdm: null,
  kills: [],
  spectator: { mode: 0, target: 0, health: {}, war3: {} },
  chat: [],
  announcement: null,
  roundEnd: null,
  notice: null,
  radar: EMPTY_RADAR,
  progressBar: null,
});

/**
 * The game hides the round clock once the bomb is planted. Frag16 Server's rules plugin then sends the bomb's fuse as a
 * round time, a second after the plant, as other servers' bomb timer plugins do. A round time this soon after a plant
 * is that fuse: the next round can't start sooner, since a planted bomb's round lasts at least another five seconds.
 */
export const BOMB_FUSE_WINDOW_MS = 3000;
/** A round time this close to the fuse's end, while it burns, is the fuse sent again (servers with mp_show_bomb_timer). */
const FUSE_MATCH_MS = 1500;

/** Whether we're alive on a team: what the HUD shows its health and money for, and the dead their spectator bar. */
export function playing(state: MatchState, me: number | null): boolean {
  const p = me === null ? undefined : state.players[me];
  // Zombie Plague's health passes 255, which the game's own health message can't carry.
  const living = state.zombie ? state.zombie.role !== "none" : state.hud.health > 0;
  return !!p && !p.dead && (p.team === "T" || p.team === "CT") && living;
}

const blankPlayer: Player = { team: "UNASSIGNED", frags: 0, deaths: 0, dead: false, bomb: false, vip: false };

function withPlayer(state: MatchState, index: number, change: Partial<Player>): MatchState {
  if (index < 1 || index > 32) return state;
  const before = state.players[index] ?? blankPlayer;
  const after = { ...before, ...change };
  if ((Object.keys(change) as (keyof Player)[]).every((k) => before[k] === after[k]) && state.players[index])
    return state;
  return { ...state, players: { ...state.players, [index]: after } };
}

function withRadar(state: MatchState, radar: Radar): MatchState {
  return radar === state.radar ? state : { ...state, radar };
}

/** A new life (ResetHUD): the last round's marks, bomb and its end are gone; teammates show again as they move. */
export function withRadarCleared(state: MatchState): MatchState {
  return withRadar(state, EMPTY_RADAR);
}

function withProgressBar(state: MatchState, progressBar: ProgressBar | null): MatchState {
  return progressBar === state.progressBar ? state : { ...state, progressBar };
}

/** A new life (ResetHUD): the radar starts afresh (withRadarCleared), and no bar from the last life runs on. */
export function withNewLife(state: MatchState): MatchState {
  return withProgressBar(withRadarCleared(state), null);
}

function withHud(state: MatchState, change: Partial<Hud>): MatchState {
  const hud = { ...state.hud, ...change };
  return (Object.keys(change) as (keyof Hud)[]).every((k) => state.hud[k] === hud[k]) ? state : { ...state, hud };
}

const reserveOf = (state: MatchState, weapon: number) => state.ammo.count[state.ammo.byWeapon[weapon] ?? -1] ?? 0;

/** VGUI menu ids the game uses for the team and skin pickers (and the buy menus, 4–10 here unused by servers). */
const VGUI_SCREEN: Record<number, GameMenu> = {
  2: "team",
  26: "skin",
  27: "skin",
  3: "buy",
  4: "buy",
  5: "buy",
  6: "buy",
  7: "buy",
  8: "buy",
};

type Message = { [N in MessageName]: { name: N; data: Decoded<N> } }[MessageName];

export function apply(state: MatchState, message: Message, now: number): MatchState {
  switch (message.name) {
    case "Health":
      return withHud(state, { health: message.data.health });
    case "Battery":
      return withHud(state, { armor: message.data.armor });
    case "ArmorType":
      return withHud(state, { helmet: message.data.helmet });
    case "Money":
      return withHud(state, { money: message.data.money });
    case "CurWeapon":
      if (!message.data.active) return state;
      return withHud(state, {
        weapon: message.data.weapon,
        clip: message.data.clip,
        reserve: reserveOf(state, message.data.weapon),
      });
    case "ItemStatus":
      return withHud(state, {
        nightVision: message.data.nightVision ? (state.hud.nightVision === "on" ? "on" : "off") : "none",
      });
    case "NVGToggle":
      return state.hud.nightVision === "none" ? state : withHud(state, { nightVision: message.data.on ? "on" : "off" });
    case "WeaponList": {
      const next = {
        ...state,
        ammo: { ...state.ammo, byWeapon: { ...state.ammo.byWeapon, [message.data.weapon]: message.data.ammo } },
      };
      return message.data.weapon === state.hud.weapon
        ? withHud(next, { reserve: reserveOf(next, state.hud.weapon) })
        : next;
    }
    case "AmmoX": {
      const next = {
        ...state,
        ammo: { ...state.ammo, count: { ...state.ammo.count, [message.data.ammo]: message.data.count } },
      };
      return withHud(next, { reserve: reserveOf(next, state.hud.weapon) });
    }
    case "ScoreInfo":
      return withPlayer(state, message.data.player, { frags: message.data.frags, deaths: message.data.deaths });
    case "ScoreAttrib":
      return withPlayer(state, message.data.player, {
        dead: message.data.dead,
        bomb: message.data.bomb,
        vip: message.data.vip,
      });
    case "TeamInfo": {
      const { player, team } = message.data;
      const next = withPlayer(state, player, { team });
      // A teammate who changed sides leaves our radar.
      return state.players[player]?.team === team ? next : withRadar(next, withoutMark(next.radar, player));
    }
    case "TeamScore": {
      const { team, score } = message.data;
      if ((team !== "T" && team !== "CT") || state.teams[team] === score) return state;
      return { ...state, teams: { ...state.teams, [team]: score } };
    }
    case "StatusIcon": {
      const on = message.data.status !== 0;
      switch (message.data.icon) {
        case "buyzone":
          return withHud(state, { buyZone: on });
        case "defuser":
          return withHud(state, { defuser: on });
        case "c4":
          // 2 (flashing) means the carrier stands in a bomb zone.
          return state.hud.bomb === "planted"
            ? state
            : withHud(state, { bomb: !on ? "none" : message.data.status === 2 ? "in-zone" : "carrying" });
        default:
          return ULTIMATE_ICONS.has(message.data.icon) ? withHud(state, { ultimate: on }) : state;
      }
    }
    case "RoundTime": {
      const { bomb, plantedAt, bombEndsAt } = state.hud;
      const endsAt = now + message.data.seconds * 1000;
      if (bomb === "planted" && bombEndsAt === null && plantedAt !== null && now - plantedAt <= BOMB_FUSE_WINDOW_MS) {
        return withHud(state, { bombEndsAt: endsAt });
      }
      // While the fuse burns, the round can't have ended (BombPickup ends it): this is the server sending the clock
      // again to a player who spawned or joined mid-round, as War3FT's respawns do. The bomb stays.
      if (bomb === "planted" && bombEndsAt !== null && now < bombEndsAt) {
        return withHud(
          state,
          Math.abs(endsAt - bombEndsAt) <= FUSE_MATCH_MS ? { bombEndsAt: endsAt } : { roundEndsAt: endsAt },
        );
      }
      // A new round's clock: buying opens again, and last round's plant or defuse is over. A freeze time's is short;
      // a round's means the round is on.
      const next = withProgressBar(
        withHud(state, {
          roundEndsAt: endsAt,
          bomb: bomb === "planted" ? "none" : bomb,
          plantedAt: null,
          bombEndsAt: null,
          buyClosed: false,
        }),
        null,
      );
      const end = next.roundEnd;
      return end && end.live === undefined && message.data.seconds * 1000 > FREEZE_MAX_MS
        ? { ...next, roundEnd: { ...end, live: now } }
        : next;
    }
    case "BombDrop": {
      const { x, y, z, planted } = message.data;
      const next = withRadar(state, withBomb(state.radar, { x, y, z, planted }));
      if (!planted) return next;
      // The plant told again, to a player who joined or spawned mid-round: the fuse burns on.
      if (next.hud.bomb === "planted" && next.hud.bombEndsAt !== null && now < next.hud.bombEndsAt) return next;
      return withHud(next, { bomb: "planted", plantedAt: now, bombEndsAt: null });
    }
    case "BombPickup": {
      // Picked up, defused or blown: off the radar.
      const next = withRadar(state, withBomb(state.radar, null));
      // Defused or blown: the bomb's part of the round is over. (A terrorist picking up a dropped bomb isn't one.)
      return next.hud.bomb === "planted" ? withHud(next, { bomb: "none", plantedAt: null, bombEndsAt: null }) : next;
    }
    case "Radar": {
      const { player, x, y, z } = message.data;
      return withRadar(state, withMark(state.radar, player, { x, y, z }, now));
    }
    case "ShowMenu": {
      const text = state.pendingMenu + message.data.text;
      if (message.data.more) return { ...state, pendingMenu: text };
      const base = { ...state, pendingMenu: "" };
      if (!text.trim() || message.data.keys === 0) return { ...base, menu: null };
      const screen = gameMenu(text);
      if (screen) return { ...base, menu: { kind: "game", screen, keys: message.data.keys, source: "text" } };
      const closesAt = message.data.time > 0 ? now + message.data.time * 1000 : null;
      // A radio menu, with its words from the game files: our radio card shows it.
      const radio = radioMenu(text);
      const words = message.data.words;
      if (radio && words)
        return {
          ...base,
          menu: { kind: "text", menu: parseTextMenu(words), text: words, keys: message.data.keys, closesAt, radio },
        };
      // One we have no screen for replaces ours in the game too, which draws it.
      if (nativeMenu(text)) return { ...base, menu: null };
      return { ...base, menu: { kind: "text", menu: parseTextMenu(text), text, keys: message.data.keys, closesAt } };
    }
    case "VGUIMenu": {
      const screen = VGUI_SCREEN[message.data.menu];
      return screen
        ? { ...state, menu: { kind: "game", screen, keys: message.data.keys, source: "vgui", menu: message.data.menu } }
        : state;
    }
    case "DeathMsg": {
      const { killer, victim, weapon, headshot } = message.data;
      const kills = [...state.kills.slice(1 - KILLS_KEPT), { killer, victim, weapon, headshot, at: now }];
      // An infected player lives on as a zombie (and leaves the humans' radar as their team changes).
      if (isInfection(message.data)) return withPlayer({ ...state, kills }, victim, {});
      return withPlayer({ ...state, kills, radar: withoutMark(state.radar, victim) }, victim, { dead: true });
    }
    case "HideWeapon":
      return state;
    case "BarTime":
      return withProgressBar(state, withBarTime(state.progressBar, message.data.seconds, 0, now));
    case "BarTime2":
      return withProgressBar(state, withBarTime(state.progressBar, message.data.seconds, message.data.percent, now));
    case "StatusText": {
      const { line, text } = message.data;
      const war3 = line === 0 ? parseWar3(text) : null;
      if (war3) return JSON.stringify(war3) === JSON.stringify(state.war3) ? state : { ...state, war3 };
      return state.status.lines[line] === text
        ? state
        : { ...state, status: { ...state.status, lines: { ...state.status.lines, [line]: text } } };
    }
    case "StatusValue": {
      const { index, value } = message.data;
      if (index === WARMUP_SLOT) return withHud(state, { warmupSeconds: value < 0 ? null : value });
      if (isZombieSlot(index)) {
        const zombie = applySlot(state.zombie, index, value, now);
        return zombie === state.zombie ? state : { ...state, zombie };
      }
      if (isVoteKickSlot(index)) {
        const voteKick = applyVoteKickSlot(state.voteKick, index, value, now);
        return voteKick === state.voteKick ? state : { ...state, voteKick };
      }
      if (isWar3Score(index)) {
        const war3Roster = applyWar3Score(state.war3Roster, index, value);
        return war3Roster === state.war3Roster ? state : { ...state, war3Roster };
      }
      if (isBadgeSlot(index)) {
        const adminBadges = applyBadgeSlot(state.adminBadges, index, value);
        return adminBadges === state.adminBadges ? state : { ...state, adminBadges };
      }
      if (isAdminSlot(index)) {
        const admin = applyAdminSlot(state.admin, value);
        return admin === state.admin ? state : { ...state, admin };
      }
      if (isGunGameScore(index)) {
        const gunGameRoster = applyGunGameScore(state.gunGameRoster, index, value);
        return gunGameRoster === state.gunGameRoster ? state : { ...state, gunGameRoster };
      }
      if (isGunGameSlot(index)) {
        const gunGame = applyGunGameSlot(state.gunGame, index, value, now);
        return gunGame === state.gunGame ? state : { ...state, gunGame };
      }
      if (isCsdmSlot(index)) {
        const csdm = applyCsdmSlot(state.csdm, index, value, now);
        return csdm === state.csdm ? state : { ...state, csdm };
      }
      return state.status.values[index] === value
        ? state
        : { ...state, status: { ...state.status, values: { ...state.status.values, [index]: value } } };
    }
    case "SpecHealth":
      return withWatchedHealth(state, state.spectator.target, message.data.health);
    case "SpecHealth2":
      return withWatchedHealth(state, message.data.player, message.data.health);
  }
}

function withWatchedHealth(state: MatchState, player: number, health: number): MatchState {
  const { spectator } = state;
  if (player < 1 || player > 32 || spectator.health[player] === health) return state;
  return { ...state, spectator: { ...spectator, health: { ...spectator.health, [player]: health } } };
}

/** Adds a chat or radio line, numbered after the last and timed `now`; only the last few are kept. */
export function withChat(state: MatchState, draft: ChatDraft, now: number): MatchState {
  const id = (state.chat.at(-1)?.id ?? 0) + 1;
  return { ...state, chat: [...state.chat, { ...draft, id, at: now }].slice(-CHAT_KEPT) };
}

/** Shows an announcement in place of the last: the plugin shows one at a time too. */
export function withAnnouncement(state: MatchState, shout: Announcement, now: number): MatchState {
  return { ...state, announcement: { id: (state.announcement?.id ?? 0) + 1, at: now, shout } };
}

/** Shows the game's centre notice in place of the last, as the game does; one that closes buying strikes the BUY flag. */
export function withNotice(state: MatchState, notice: Notice, now: number): MatchState {
  const shown = { ...state, notice: { id: (state.notice?.id ?? 0) + 1, at: now, notice } };
  return notice.buyClosed ? withHud(shown, { buyClosed: true }) : shown;
}

/**
 * Adds War3FT's award, or a level gained, to the pop-up: within XP_JOIN_MS of the last part it joins it (a loss
 * doesn't join a gain, nor a gain a loss), anything later starts afresh.
 */
export function withXpGain(state: MatchState, part: War3Award | "level", now: number): MatchState {
  const last = state.xpGain;
  const id = (last?.id ?? 0) + 1;
  const fresh = last !== null && now - last.at < XP_JOIN_MS;
  if (part === "level") {
    return {
      ...state,
      xpGain: fresh ? { ...last, id, at: now, levelUp: true } : { id, at: now, xp: 0, reasons: [], levelUp: true },
    };
  }
  const joins = fresh && (last.xp === 0 || Math.sign(last.xp) === Math.sign(part.xp));
  if (!joins) return { ...state, xpGain: { id, at: now, xp: part.xp, reasons: [part.reason], levelUp: false } };
  const reasons = last.reasons.includes(part.reason) ? last.reasons : [...last.reasons, part.reason];
  return { ...state, xpGain: { ...last, id, at: now, xp: last.xp + part.xp, reasons } };
}

/** Takes a dead player's own level and XP (parseWar3Xp) into the race the status line gave while they lived. */
export function withWar3Xp(state: MatchState, xp: War3Xp): MatchState {
  const { war3 } = state;
  if (!war3 || (war3.level === xp.level && war3.xp === xp.xp && war3.next === xp.next)) return state;
  return { ...state, war3: { ...war3, ...xp } };
}

/**
 * Takes the round's result or StatsX's block into the round's end. They come a moment apart, in either order: a part
 * within ROUND_END_JOIN_MS of the last joins it, anything later starts the next round's end. StatsX shows its block
 * again to each player who spawns while it would still be up (statsx.sma delay_spawn): the same block, which stays the
 * round's end it came with. The next round's block differs, if only in the team scores.
 */
export function withRoundEnd(
  state: MatchState,
  part: { result: RoundResult } | { stats: RoundStats },
  now: number,
): MatchState {
  const last = state.roundEnd;
  if ("stats" in part && last?.stats && JSON.stringify(last.stats) === JSON.stringify(part.stats)) return state;
  // The bomb blown or defused ended it: the radar shows that where the bomb was planted.
  const bomb = "result" in part ? part.result.bomb : undefined;
  const radar = bomb ? withBlast(state.radar, bomb, now) : state.radar;
  if (last && now - last.at < ROUND_END_JOIN_MS) return { ...state, radar, roundEnd: { ...last, ...part } };
  return { ...state, radar, roundEnd: { id: (last?.id ?? 0) + 1, at: now, result: null, stats: null, ...part } };
}

/** Takes War3FT's note on a player watched (parseWar3Spec). */
export function watchedWar3(state: MatchState, player: number, status: War3Status): MatchState {
  const { spectator } = state;
  if (player < 1 || player > 32 || JSON.stringify(spectator.war3[player]) === JSON.stringify(status)) return state;
  return { ...state, spectator: { ...spectator, war3: { ...spectator.war3, [player]: status } } };
}

/** Takes the camera as the client has it now (it sends no message when it changes, so it is read). */
export function watch(state: MatchState, view: { mode: number; target: number }): MatchState {
  const { spectator } = state;
  if (spectator.mode === view.mode && spectator.target === view.target) return state;
  return { ...state, spectator: { ...spectator, mode: view.mode, target: view.target } };
}

/** Takes the admin plugin's lists (readListLine), with the role they came with. */
export function withAdminLists(state: MatchState, lists: AdminLists & { role: Admin["role"] }): MatchState {
  const { role, ...rest } = lists;
  return { ...state, admin: { role, lists: role === "none" ? null : rest } };
}

/** Closes the open menu (a pick was sent, Esc, or its time ran out). */
export const closeMenu = (state: MatchState): MatchState => (state.menu ? { ...state, menu: null } : state);
