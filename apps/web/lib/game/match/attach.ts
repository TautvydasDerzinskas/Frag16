// Connects a running engine to the in-game screens: hooks the server's HUD messages into a MatchStore, hides the
// parts of the game's own HUD that our screens replace (the spectator screen among them), and sends the player's
// picks back as console commands.
import type { Booted } from "../engine/boot";
import { playerSource, type PlayerSource } from "../engine/players";
import { hudTextReader } from "../engine/hudText";
import { hideAmmoCounter, hideHudElements, type HudElement } from "../engine/hudElements";
import { spectatorSource, type SpectatorSource } from "../engine/spectator";
import type { FrameCounter } from "../engine/frames";
import { weaponReader } from "../engine/weapons";
import { viewSource, type ViewSource } from "../engine/view";
import { hookUserMessages, type MessageHooks, type MessageListener } from "../engine/userMessages";
import { blobUrl, type Pictures, picturesFrom } from "../model/pictures";
import {
  type ChatContext,
  type ChatDraft,
  consoleText,
  PRINT,
  printedText,
  readSayText,
  readTextMsg,
  sayTextLine,
  type TextMsg,
  textMsgLine,
} from "./chat";
import { gameWords, type Lexicon } from "./lexicon";
import { decode, MessageReader, type MessageName, type ShowMenu } from "./messages";
import { withMenuWords } from "./menu";
import { MatchStore } from "./store";
import { parseAnnouncement, roundStreak } from "./announce";
import { parseRoundStats, roundResult } from "./roundEnd";
import {
  WARMUP_SLOT,
  watchedWar3,
  withAdminLists,
  withAnnouncement,
  withChat,
  withNotice,
  withNewLife,
  withRoundEnd,
  withWar3Xp,
  withXpGain,
} from "./state";
import { centreNotice, saidByKeypad } from "./notices";
import {
  isWar3LevelUp,
  isWar3RaceInfo,
  parseWar3Award,
  parseWar3Spec,
  parseWar3Xp,
  ULTIMATE_ICONS,
  war3ChatAlert,
  type War3Alert,
} from "./war3";
import { isWar3Score } from "./war3Scores";
import { isVoteKickSlot } from "./voteKick";
import { isAdminSlot, type ListDraft, readListLine } from "./admin";
import { isZombieSlot } from "./zombie";
import { keepModeSettings } from "./modeSettings";
import { isGunGameScore } from "./gungameScores";
import { isGunGameSlot } from "./gungame";
import { takeRotation } from "./rotation";
import { isCsdmSlot } from "./csdm";

/**
 * The HideWeapon bit the game's HUD obeys for the parts ours replaces. cs16-client hides its health, armour, clock,
 * money, scenario icon and radar with it; its own bits for the clock and money (16, 32) do nothing.
 */
export const HIDE = { health: 8 } as const;
/** The game's HUD elements ours replaces that are switched off by their Draw, so the radar can stay. */
export const STOCK_ELEMENTS: readonly HudElement[] = ["health", "armour", "scenario", "timer", "money"];

/**
 * The HideWeapon bits that keep the game's HUD out of the way of ours: none when its Draws are switched off
 * (`drawsOff`, STOCK_ELEMENTS). Otherwise the health bit, which takes the game's radar with it (cs16-client's
 * CHudRadar::Draw), the one part it keeps when ours can't run.
 */
export function stockHudBits(drawsOff: boolean): number {
  return drawsOff ? 0 : HIDE.health;
}
/** Status icons our HUD draws instead of the game. */
const OUR_ICONS = new Set(["c4", "buyzone", "defuser"]);

/** The match as our screens see it; its pictures come from the game files the engine has. */
export type MatchLink = Pictures & {
  store: MatchStore;
  players: PlayerSource | undefined;
  /** The weapons we have, one bit per weapon id. */
  weapons: (() => number) | undefined;
  /** The spectator camera, as the client has it (see useCamera). */
  spectator: SpectatorSource | undefined;
  /**
   * The camera our radar turns with (engine/view); undefined when the client lacks it or its own radar couldn't be
   * switched off, and the game's radar stays.
   */
  view: ViewSource | undefined;
  /** The engine's frames, for the FPS counter. */
  frames: FrameCounter;
  /** Runs a console command, as if typed in the game's console. */
  command(text: string): void;
  /** False when the native counter has to stay. */
  customAmmo?: boolean;
  hooked: string[];
};

/** Whether our screens replace what the game would draw for this message, so the game shouldn't draw it. */
export function replacedByUs(store: MatchStore, name: MessageName, bytes: Uint8Array): boolean {
  if (name === "StatusIcon") {
    const { icon } = decode.StatusIcon(new MessageReader(bytes));
    // War3FT's ultimate icon, once the HUD's War3FT panel shows the ultimate instead.
    return OUR_ICONS.has(icon) || (ULTIMATE_ICONS.has(icon) && store.get().war3 !== null);
  }
  // The keypad under the crosshair takes the place of the game's progress bar (keypad.ts).
  if (name === "BarTime" || name === "BarTime2") return true;
  // The game draws the status line where our health and armour are; the HUD shows it above them.
  if (name === "StatusText") return true;
  // The game opens its scoreboard whenever its health is 0 (cs16-client 0.1.2 predates cl_show_scoreboard_on_death).
  // A death's 0 stays ours: the game keeps the health it had, which only draws its own health number, hidden here.
  if (name === "Health") return decode.Health(new MessageReader(bytes)).health === 0;
  // These plugin slots are for our HUD only.
  if (name === "StatusValue") {
    const { index } = decode.StatusValue(new MessageReader(bytes));
    return (
      index === WARMUP_SLOT ||
      isZombieSlot(index) ||
      isVoteKickSlot(index) ||
      isAdminSlot(index) ||
      isGunGameSlot(index) ||
      isGunGameScore(index) ||
      isCsdmSlot(index) ||
      isWar3Score(index)
    );
  }
  // The HUD's kill feed shows every death in the game's corner, with infections among them on Zombie Plague.
  if (name === "DeathMsg") return true;
  // A menu our screens show (the store has just taken it): the game's own would sit on top of ours.
  if (name === "ShowMenu" || name === "VGUIMenu") return store.get().menu !== null || store.get().pendingMenu !== "";
  return false;
}

/**
 * Players' chat, radio calls and plugins' chat lines go to our chat (chat.ts), so the game's own chat, which would sit
 * under the HUD's bottom-left stack, stays empty. Anything else these messages carry stays the game's.
 */
export function chatListeners(
  store: MatchStore,
  context: ChatContext,
  now: () => number = Date.now,
): Record<"SayText" | "TextMsg", MessageListener> {
  const take = (draft: ChatDraft | null) => {
    if (!draft) return true;
    store.update((s) => withChat(s, draft, now()));
    return false;
  };
  return {
    SayText: (bytes) => take(sayTextLine(readSayText(bytes), context)),
    TextMsg: (bytes) => {
      const message = readTextMsg(bytes);
      const streak = message.dest === PRINT.talk && roundStreak(printedText(message));
      if (!streak) return take(textMsgLine(message, context));
      store.update((s) => withAnnouncement(s, streak, now()));
      return false;
    },
  };
}

/**
 * A plugin's HUD text our HUD shows in its own style: Ultimate Sounds' announcements, and War3FT's lines for a dead
 * player, on themselves and on the player they watch (`watched`, 0 for none yet). The HUD's War3FT panel shows the
 * player watched, so neither line is drawn by the game. War3FT's race info goes too: the panel shows the race and
 * level, and the skills menu the skills. False when it took the text.
 */
export function takeHudText(store: MatchStore, text: string, watched: number, now: number = Date.now()): boolean {
  if (text.trim() === "Ultimate is ready.") return takeWar3Alert(store, { kind: "ready" }, now);
  const shout = parseAnnouncement(text);
  if (shout) {
    store.update((s) => withAnnouncement(s, shout, now));
    return false;
  }
  const stats = parseRoundStats(text);
  if (stats) {
    store.update((s) => withRoundEnd(s, { stats }, now));
    return false;
  }
  if (isWar3LevelUp(text)) {
    // War3FT says it in the middle of the screen; the pop-up beside its panel says it while the panel is ours.
    if (store.get().hud.health <= 0) return true;
    store.update((s) => withXpGain(s, "level", now));
    return false;
  }
  // At every spawn, for 8 seconds in the middle of the screen.
  if (isWar3RaceInfo(text)) return false;
  const xp = parseWar3Xp(text);
  if (xp) {
    store.update((s) => withWar3Xp(s, xp));
    return false;
  }
  const war3 = parseWar3Spec(text);
  if (!war3) return true;
  // Just after a death the camera may not have a player yet.
  if (watched !== 0) store.update((s) => watchedWar3(s, watched, war3));
  return false;
}

/**
 * The game's centre messages our HUD shows in its own style: a round's result, under the clock with StatsX's awards
 * (roundEnd.ts), the bomb being planted, in the announcements' band, and the game's notices, beside what each is about
 * (notices.ts). A defuse starting goes unsaid: the keypad says it. False when it took the message.
 */
export function takeCentreText(store: MatchStore, message: TextMsg, now: number = Date.now()): boolean {
  if (message.dest !== PRINT.center) return true;
  if (saidByKeypad(message.text)) return false;
  const result = roundResult(message.text);
  if (result) {
    store.update((s) => withRoundEnd(s, { result }, now));
    return false;
  }
  if (message.text.toLowerCase() === "#bomb_planted") {
    store.update((s) => withAnnouncement(s, { kind: "bomb" }, now));
    return false;
  }
  const notice = centreNotice(message.text, message.args);
  if (!notice) return true;
  store.update((s) => withNotice(s, notice, now));
  return false;
}

function takeWar3Alert(store: MatchStore, alert: War3Alert, at: number): boolean {
  const { war3, hud } = store.get();
  // Phoenix can announce the revive before the server restores Health. Only our own panel reads this alert.
  if (!war3?.race || (hud.health <= 0 && alert.kind !== "revive")) return true;
  store.update((state) => ({ ...state, war3Alert: { at, alert } }));
  return false;
}

/**
 * War3FT's chat lines about XP the player got or lost go to the pop-up beside the HUD's War3FT panel (withXpGain)
 * instead of the chat. While dead the panel shows the player watched, so the line stays in the chat then. False when it
 * took the message.
 */
export function takeWar3Award(store: MatchStore, message: TextMsg, now: number = Date.now()): boolean {
  if (message.dest !== PRINT.talk) return true;
  const text = printedText(message);
  const alert = war3ChatAlert(text);
  if (alert) return takeWar3Alert(store, alert, now);
  const award = parseWar3Award(text);
  if (!award || store.get().hud.health <= 0) return true;
  store.update((s) => withXpGain(s, award, now));
  return false;
}

/**
 * The admin plugin's answers to oa_list, console lines that start "[oa] ": read into the store once the last comes,
 * and kept out of the console. The listener returns false for the lines it took.
 */
export function adminListListener(store: MatchStore): (message: TextMsg) => boolean {
  let draft: ListDraft | null = null;
  return (message) => {
    const text = consoleText(message);
    const read = text === null ? null : readListLine(draft, text);
    if (!read) return true;
    draft = read.draft;
    if (read.done) {
      const lists = read.done;
      store.update((s) => withAdminLists(s, lists));
    }
    return false;
  };
}

export function attachMatch(booted: Booted, rotate: (map: string) => void): MatchLink {
  const { runtime, engine } = booted;
  if (!runtime) throw new Error("The engine started without its runtime.");
  const store = new MatchStore();
  let hooks: MessageHooks | undefined;
  const drawsOff = hideHudElements(runtime, STOCK_ELEMENTS);
  if (!drawsOff) console.warn("[game] The game's radar is hidden: its health and armour Draws weren't found.");
  const stockBits = stockHudBits(drawsOff);
  const hideStock = () => stockBits && hooks?.inject("HideWeapon", Uint8Array.of(stockBits));

  const players = playerSource(runtime);
  const weapons = weaponReader(runtime);
  // The persistent inventory replaces the temporary pickup list even if the native counter stays.
  if (weapons) engine.Cmd_ExecuteString("hud_drawhistory_time 0");

  // The game's words for chat, radio and the radio menus, read from its files the first time something needs them.
  const readGameFile = (path: string) => engine.em!.FS.readFile(`/rodir/${path}`) as Uint8Array;
  let lexicon: Lexicon | undefined;
  const words: Lexicon = { word: (token) => (lexicon ??= gameWords(readGameFile)).word(token) };

  const listeners: Record<string, MessageListener> = {};
  for (const name of Object.keys(decode) as MessageName[]) {
    listeners[name] = (bytes) => {
      if (name === "HideWeapon") {
        // The server shows and hides parts of the HUD with this; ours stay hidden whatever it asks.
        bytes[0] = bytes[0]! | stockBits;
        return true;
      }
      const data = decode[name](new MessageReader(bytes));
      store.dispatch({ name, data: name === "ShowMenu" ? withMenuWords(data as ShowMenu, words) : data } as Parameters<
        MatchStore["dispatch"]
      >[0]);
      return !replacedByUs(store, name, bytes);
    };
  }
  // A new life or a new connection resets the game's HUD, which shows its own health and money again. A new life
  // also starts the radar afresh, with no progress bar from the last.
  listeners.ResetHUD = () => {
    store.update(withNewLife);
    queueMicrotask(hideStock);
  };
  listeners.InitHUD = () => void queueMicrotask(hideStock);
  // A plugin's HUD text: the parts our HUD shows in its own style (takeHudText).
  const spectator = spectatorSource(runtime);
  const readHudText = hudTextReader(runtime);
  listeners.HudText = (bytes) => {
    const note = readHudText(bytes);
    return !note || takeHudText(store, note.text, spectator?.read().target ?? 0);
  };

  const chat = chatListeners(store, {
    words,
    nameOf: (index) => players?.read().find((p) => p.index === index)?.name,
    teamOf: (index) => store.get().players[index]?.team,
  });
  listeners.SayText = chat.SayText;
  const adminLists = adminListListener(store);
  listeners.TextMsg = (bytes) => {
    const message = readTextMsg(bytes);
    return (
      takeRotation(store, message, rotate) &&
      adminLists(message) &&
      takeCentreText(store, message) &&
      takeWar3Award(store, message) &&
      chat.TextMsg(bytes)
    );
  };

  hooks = hookUserMessages(runtime, listeners, (error) => console.warn("[game] HUD message:", error));
  hideStock();
  // What Zombie Plague and War3FT need from the player's settings (modeSettings.ts). The store learns of a mode inside a
  // message's handling, so the commands wait until the engine has finished with the message.
  keepModeSettings(store, (text) => queueMicrotask(() => engine.Cmd_ExecuteString(text)));
  // The HUD's label shows whom a dead player watches, so the client's own spectator bars go.
  if (spectator && !hideHudElements(runtime, ["spectator"]))
    console.warn("[game] The game's spectator screen stays: its Draw wasn't found.");
  // Our radar replaces the game's when it can follow the camera; otherwise the game's stays.
  const camera = viewSource(runtime);
  const view = camera && hideHudElements(runtime, ["radar"]) ? camera : undefined;
  if (!view) console.warn("[game] The game's radar stays: the camera or its Draw wasn't found.");
  const pictures = picturesFrom(async (path) => readGameFile(path), blobUrl);
  return {
    store,
    players,
    weapons,
    spectator,
    view,
    frames: booted.frames,
    command: (text) => engine.Cmd_ExecuteString(text),
    customAmmo:
      ["CurWeapon", "AmmoX", "WeaponList"].every((name) => hooks.hooked.includes(name)) && hideAmmoCounter(runtime),
    hooked: hooks.hooked,
    image: pictures.image,
    model: pictures.model,
    hud: pictures.hud,
  };
}
