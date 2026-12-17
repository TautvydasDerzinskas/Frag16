// Chat and radio lines (design/hud-chat-war3.html, option A): what players say (SayText), radio calls and plugins'
// chat text (TextMsg), as lines our HUD shows at the top of its bottom-left stack in place of the game's own chat.
// Pure, so every message the server sends is tested.
import { fill, type Lexicon, localise, NO_WORDS } from "./lexicon";
import { MessageReader, type TeamName } from "./messages";

/** TextMsg destinations (the game DLL's HUD_PRINT*): chat, radio and the corner notices are ours. */
export const PRINT = { notify: 1, console: 2, talk: 3, center: 4, radio: 5 } as const;

export type ChatTag = "radio" | "team" | "dead" | "spec";
/** A run of text in one colour: the game's own, the sender's team colour, or the green plugins highlight with. */
export type ChatSpan = { text: string; tone: "plain" | "team" | "green" };

/** A chat line before the store numbers and times it. */
export type ChatDraft = {
  /** The player who sent it, by index; 0 for the server or a plugin. */
  sender: number;
  /** Shown before the text in the sender's team colour; empty for the server's and plugins' lines. */
  name: string;
  team: TeamName | null;
  tags: ChatTag[];
  spans: ChatSpan[];
};
export type ChatLine = ChatDraft & { id: number; at: number };

/** What a line needs from the match: the game's words, and players' names and teams by index. */
export type ChatContext = {
  words: Lexicon;
  nameOf(player: number): string | undefined;
  teamOf(player: number): TeamName | undefined;
};

export type SayText = { sender: number; format: string; args: string[] };
export type TextMsg = { dest: number; text: string; args: string[] };

const rest = (r: MessageReader): string[] => {
  const out: string[] = [];
  while (!r.done) out.push(r.string());
  return out;
};

export function readSayText(bytes: Uint8Array): SayText {
  const r = new MessageReader(bytes);
  return { sender: r.byte(), format: r.string(), args: rest(r) };
}

/**
 * A plugin's line as the player sees it. AMX Mod X sends what a plugin prints as the argument of "%s" in CS, so a
 * line read for its words needs its arguments put in.
 */
export const printedText = (message: TextMsg): string => fill(NO_WORDS, message.text, message.args);

/** The text of a line a plugin printed to our console (client_print with print_console); null for other messages. */
export function consoleText(message: TextMsg): string | null {
  return message.dest === PRINT.console ? printedText(message).trimEnd() : null;
}

export function readTextMsg(bytes: Uint8Array): TextMsg {
  const r = new MessageReader(bytes);
  return { dest: r.byte(), text: r.string(), args: rest(r) };
}

/** The game's chat formats, by token, and the tags each gives its lines. */
const CHAT_FORMATS: Record<string, ChatTag[]> = {
  "#cstrike_chat_all": [],
  "#cstrike_chat_alldead": ["dead"],
  "#cstrike_chat_allspec": ["spec"],
  "#cstrike_chat_ct": ["team"],
  "#cstrike_chat_t": ["team"],
  "#cstrike_chat_ct_dead": ["team", "dead"],
  "#cstrike_chat_t_dead": ["team", "dead"],
  "#cstrike_chat_spec": ["team", "spec"],
};

const TONES: Record<number, ChatSpan["tone"]> = { 1: "plain", 2: "team", 3: "team", 4: "green" };

/**
 * Splits text at the game's colour codes (1 plain, 2 and 3 team colour, 4 green) into runs, dropping other control
 * characters and the line breaks the server ends lines with.
 */
export function chatSpans(text: string): ChatSpan[] {
  const spans: ChatSpan[] = [];
  let tone: ChatSpan["tone"] = "plain";
  let run = "";
  const flush = () => {
    if (run) spans.push({ text: run, tone });
    run = "";
  };
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (code < 0x20 || code === 0x7f) {
      if (TONES[code]) {
        flush();
        tone = TONES[code]!;
      } else if (code === 0x0a && run) run += " ";
      continue;
    }
    run += ch;
  }
  flush();
  // Trim the line as a whole: spaces at its ends and runs left empty.
  if (spans.length) {
    spans[0] = { ...spans[0]!, text: spans[0]!.text.trimStart() };
    const last = spans.length - 1;
    spans[last] = { ...spans[last]!, text: spans[last]!.text.trimEnd() };
  }
  return spans.filter((s) => s.text !== "");
}

/** The game's notices of a player joining a team, by token, with the team they join. */
const JOIN_NOTICES: Record<string, TeamName> = {
  "#game_join_terrorist": "T",
  "#game_join_terrorist_auto": "T",
  "#game_join_ct": "CT",
  "#game_join_ct_auto": "CT",
};

const plain = (text: string): ChatSpan[] => chatSpans(text).map((s) => ({ ...s, tone: "plain" as const }));

/** A player's chat (SayText), or a plugin's coloured text sent the same way; null for nothing to show. */
export function sayTextLine(message: SayText, context: ChatContext): ChatDraft | null {
  const { sender, format, args } = message;
  const team = context.teamOf(sender) ?? null;
  const tags = CHAT_FORMATS[format.toLowerCase()];
  if (tags) {
    // The client fills in the sender's name when the server leaves it empty, as ReGameDLL does.
    const name = (args[0] || context.nameOf(sender) || "").trim();
    const spans = plain(args[1] ?? "");
    return spans.length ? { sender, name, team, tags, spans } : null;
  }
  // Anything else (a name change, a plugin's coloured line) is the format's own text with the arguments in it.
  const spans = chatSpans(fill(context.words, localise(context.words, format), args));
  return spans.length ? { sender, name: "", team, tags: [], spans } : null;
}

/**
 * A radio call, a chat line from the server or a plugin, or a notice the game would draw in its corner, such as a player
 * joining a team (TextMsg); null for the centre of the screen and the console, which stay the game's.
 */
export function textMsgLine(message: TextMsg, context: ChatContext): ChatDraft | null {
  const { dest, text, args } = message;
  if (dest === PRINT.radio) {
    // The sender's index, then "#Game_radio", the sender's name and the call ("#Fire_in_the_hole"), the call last.
    const sender = Number.parseInt(text, 10) || 0;
    const call = args.length > 2 ? args[args.length - 1]! : "";
    const spans = plain(localise(context.words, call));
    if (!spans.length) return null;
    const name = (args[1] || context.nameOf(sender) || "").trim();
    return { sender, name, team: context.teamOf(sender) ?? null, tags: ["radio"], spans };
  }
  if (dest === PRINT.notify) {
    const template = localise(context.words, text);
    // A token without words would show as "#Token": the game, which has its own, draws that notice.
    if (template.startsWith("#")) return null;
    // A player joining a team is named in that team's colour (the game's colour code 3, the line's team).
    const team = JOIN_NOTICES[text.toLowerCase()] ?? null;
    const values = team ? args.map((arg, i) => (i === 0 ? `\u0003${arg}\u0001` : arg)) : args;
    const spans = chatSpans(fill(context.words, template, values));
    return spans.length ? { sender: 0, name: "", team, tags: [], spans } : null;
  }
  if (dest !== PRINT.talk) return null;
  const spans = chatSpans(fill(context.words, localise(context.words, text), args));
  return spans.length ? { sender: 0, name: "", team: null, tags: [], spans } : null;
}

/** Lines kept: the HUD shows the last few while they are fresh (CHAT_SHOWN, CHAT_SHOW_MS). */
export const CHAT_KEPT = 8;
export const CHAT_SHOWN = 5;
export const CHAT_SHOW_MS = 8000;

/** The lines to show at `now`: the last few still fresh, oldest first. */
export const freshLines = (lines: readonly ChatLine[], now: number): ChatLine[] =>
  lines.filter((l) => now - l.at < CHAT_SHOW_MS).slice(-CHAT_SHOWN);

/** The lines the HUD shows: the fresh ones, or while the chat box is open, every line kept, however old. */
export const shownLines = (lines: readonly ChatLine[], now: number, boxOpen: boolean): ChatLine[] =>
  boxOpen ? lines.slice(-CHAT_KEPT) : freshLines(lines, now);

/** When the next shown line goes stale, for the HUD to redraw then; null with none shown. */
export function nextStale(lines: readonly ChatLine[], now: number): number | null {
  const fresh = freshLines(lines, now);
  return fresh.length ? Math.min(...fresh.map((l) => l.at + CHAT_SHOW_MS)) : null;
}
