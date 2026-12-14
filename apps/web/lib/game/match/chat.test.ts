import { describe, expect, it } from "vitest";
import {
  type ChatContext,
  type ChatLine,
  CHAT_SHOW_MS,
  chatSpans,
  freshLines,
  nextStale,
  PRINT,
  readSayText,
  readTextMsg,
  sayTextLine,
  shownLines,
  textMsgLine,
} from "./chat";
import { lexicon } from "./lexicon";
import type { TeamName } from "./messages";

/** A message as the server writes it: a byte, then NUL-terminated strings. */
const message = (byte: number, ...strings: string[]) => {
  const text = new TextEncoder();
  return Uint8Array.from([byte, ...strings.flatMap((s) => [...text.encode(s), 0])]);
};

const NAMES: Record<number, string> = { 3: "Ghost", 7: "Moss", 8: "Koala" };
const TEAMS: Record<number, TeamName> = { 3: "T", 7: "CT", 8: "CT" };
const context: ChatContext = {
  words: lexicon(
    new Map([
      ["fire_in_the_hole", "Fire in the hole!"],
      ["game_radio", "%s1 (RADIO): %s2"],
      ["cstrike_name_change", "\u0001* \u0003%s1\u0001 changed name to \u0003%s2"],
      ["game_teammate_attack", "%s attacked a teammate"],
      ["game_join_terrorist", "%s1 is joining the Terrorist force"],
      ["game_join_ct_auto", "%s1 is joining the Counter-Terrorist force (auto)"],
    ]),
  ),
  nameOf: (i) => NAMES[i],
  teamOf: (i) => TEAMS[i],
};

describe("chat messages", () => {
  it("reads SayText and TextMsg as the server writes them", () => {
    expect(readSayText(message(7, "#Cstrike_Chat_All", "", "rush b\n"))).toEqual({
      sender: 7,
      format: "#Cstrike_Chat_All",
      args: ["", "rush b\n"],
    });
    expect(readTextMsg(message(5, "8", "#Game_radio", "Koala", "#Fire_in_the_hole"))).toEqual({
      dest: 5,
      text: "8",
      args: ["#Game_radio", "Koala", "#Fire_in_the_hole"],
    });
  });

  it("shows what a player says, with the sender's name and team, tagged for team and dead chat", () => {
    expect(sayTextLine(readSayText(message(7, "#Cstrike_Chat_All", "", "rush b\n")), context)).toEqual({
      sender: 7,
      name: "Moss",
      team: "CT",
      tags: [],
      spans: [{ text: "rush b", tone: "plain" }],
    });
    expect(
      sayTextLine({ sender: 3, format: "#Cstrike_Chat_T_Dead", args: ["Ghost", "behind the boxes"] }, context),
    ).toMatchObject({
      name: "Ghost",
      team: "T",
      tags: ["team", "dead"],
    });
    expect(sayTextLine({ sender: 7, format: "#Cstrike_Chat_AllSpec", args: ["", "gg"] }, context)?.tags).toEqual([
      "spec",
    ]);
    // Nothing said, nothing shown.
    expect(sayTextLine({ sender: 7, format: "#Cstrike_Chat_All", args: ["", "\n"] }, context)).toBeNull();
  });

  it("shows a plugin's coloured line, and a name change, as lines without a sender's name", () => {
    expect(
      sayTextLine({ sender: 7, format: "\u0004[ZP]\u0001 You bought a \u0003Napalm Nade", args: [] }, context),
    ).toEqual({
      sender: 7,
      name: "",
      team: "CT",
      tags: [],
      spans: [
        { text: "[ZP]", tone: "green" },
        { text: " You bought a ", tone: "plain" },
        { text: "Napalm Nade", tone: "team" },
      ],
    });
    expect(sayTextLine({ sender: 7, format: "#Cstrike_Name_Change", args: ["Moss", "Mossy"] }, context)?.spans).toEqual(
      [
        { text: "* ", tone: "plain" },
        { text: "Moss", tone: "team" },
        { text: " changed name to ", tone: "plain" },
        { text: "Mossy", tone: "team" },
      ],
    );
  });

  it("shows a radio call in the game's words, from the player who sent it", () => {
    expect(
      textMsgLine(readTextMsg(message(PRINT.radio, "8", "#Game_radio", "Koala", "#Fire_in_the_hole")), context),
    ).toEqual({
      sender: 8,
      name: "Koala",
      team: "CT",
      tags: ["radio"],
      spans: [{ text: "Fire in the hole!", tone: "plain" }],
    });
    // Condition Zero's form names a place before the call; the call is still last.
    expect(
      textMsgLine(
        { dest: PRINT.radio, text: "7", args: ["#Game_radio_location", "Moss", "BombsiteA", "#Fire_in_the_hole"] },
        context,
      )?.spans,
    ).toEqual([{ text: "Fire in the hole!", tone: "plain" }]);
  });

  it("shows the server's and plugins' chat lines, and leaves the rest to the game", () => {
    expect(textMsgLine({ dest: PRINT.talk, text: "You're on a streak of 4!", args: [] }, context)).toEqual({
      sender: 0,
      name: "",
      team: null,
      tags: [],
      spans: [{ text: "You're on a streak of 4!", tone: "plain" }],
    });
    expect(textMsgLine({ dest: PRINT.talk, text: "#Game_teammate_attack", args: ["Moss"] }, context)?.spans).toEqual([
      { text: "Moss attacked a teammate", tone: "plain" },
    ]);
    for (const dest of [PRINT.console, PRINT.center])
      expect(textMsgLine({ dest, text: "#Game_join_ct", args: ["Moss"] }, context)).toBeNull();
  });

  it("moves the game's corner notices into the chat, naming a player who joins a team in its colour", () => {
    expect(textMsgLine(readTextMsg(message(PRINT.notify, "#Game_join_terrorist", "Ghost")), context)).toEqual({
      sender: 0,
      name: "",
      team: "T",
      tags: [],
      spans: [
        { text: "Ghost", tone: "team" },
        { text: " is joining the Terrorist force", tone: "plain" },
      ],
    });
    expect(textMsgLine({ dest: PRINT.notify, text: "#Game_join_ct_auto", args: ["Moss"] }, context)).toMatchObject({
      team: "CT",
      spans: [
        { text: "Moss", tone: "team" },
        { text: " is joining the Counter-Terrorist force (auto)", tone: "plain" },
      ],
    });
    // Any other notice, a plugin's included, is a plain server line.
    expect(textMsgLine({ dest: PRINT.notify, text: "#Game_teammate_attack", args: ["Moss"] }, context)).toEqual({
      sender: 0,
      name: "",
      team: null,
      tags: [],
      spans: [{ text: "Moss attacked a teammate", tone: "plain" }],
    });
    expect(textMsgLine({ dest: PRINT.notify, text: "", args: [] }, context)).toBeNull();
    // A token without words stays the game's, which has its own.
    expect(textMsgLine({ dest: PRINT.notify, text: "#Game_unknown", args: ["Moss"] }, context)).toBeNull();
  });

  it("splits colour codes into runs and trims the line", () => {
    expect(chatSpans("\u0001  hello \u0004world\n")).toEqual([
      { text: "hello ", tone: "plain" },
      { text: "world", tone: "green" },
    ]);
    expect(chatSpans("one\ntwo")).toEqual([{ text: "one two", tone: "plain" }]);
    expect(chatSpans("\u0003\u0001")).toEqual([]);
  });

  it("shows the last five lines for eight seconds each", () => {
    const line = (id: number, at: number): ChatLine => ({
      id,
      at,
      sender: 0,
      name: "",
      team: null,
      tags: [],
      spans: [{ text: String(id), tone: "plain" }],
    });
    const lines = [line(1, 0), line(2, 1000), line(3, 2000), line(4, 3000), line(5, 4000), line(6, 5000)];
    expect(freshLines(lines, 5000).map((l) => l.id)).toEqual([2, 3, 4, 5, 6]);
    expect(freshLines(lines, 1000 + CHAT_SHOW_MS).map((l) => l.id)).toEqual([3, 4, 5, 6]);
    expect(nextStale(lines, 5000)).toBe(1000 + CHAT_SHOW_MS);
    expect(nextStale(lines, 5000 + CHAT_SHOW_MS)).toBeNull();
    // While the chat box is open, every line kept shows, however old; as it closes, only the fresh ones again.
    const later = 60_000;
    expect(shownLines(lines, later, true).map((l) => l.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(shownLines(lines, later, false)).toEqual([]);
  });
});
