import { describe, expect, it } from "vitest";
import { chatBoxKey, fitSay, SAY_MAX_BYTES, sayCommand } from "./chatBox";

describe("the chat box", () => {
  it("says to everyone or to the team, as one quoted argument", () => {
    expect(sayCommand("gg wp", "all")).toBe('say "gg wp"');
    expect(sayCommand("  rush B  ", "team")).toBe('say_team "rush B"');
  });

  it("keeps a line from ending the command or colouring the chat", () => {
    // A double quote would end the argument, so it turns single.
    expect(sayCommand('he said "go"', "all")).toBe(`say "he said 'go'"`);
    // A line break would end the command; 1–4 are the game's colour codes.
    expect(sayCommand("a\nquit", "all")).toBe('say "a quit"');
    expect(sayCommand("\u0004green", "team")).toBe('say_team "green"');
    // A semicolon inside the quotes is just text.
    expect(sayCommand("go; quit", "all")).toBe('say "go; quit"');
  });

  it("sends nothing for an empty line", () => {
    expect(sayCommand("", "all")).toBeNull();
    expect(sayCommand("   \t ", "team")).toBeNull();
  });

  it("cuts a long line to what the game sends, never inside a character", () => {
    expect(fitSay("a".repeat(200))).toHaveLength(SAY_MAX_BYTES);
    expect(fitSay("short")).toBe("short");
    // "ž" is two bytes: 63 of them make 126, and a 64th would make 128.
    const cut = fitSay("ž".repeat(100));
    expect(cut).toBe("ž".repeat(63));
    expect(new TextEncoder().encode(cut).length).toBeLessThanOrEqual(SAY_MAX_BYTES);
    // An emoji (two UTF-16 units, four bytes) goes whole or not at all.
    expect(fitSay(`${"a".repeat(125)}🙂`)).toBe("a".repeat(125));
    expect(sayCommand("b".repeat(300), "all")).toBe(`say "${"b".repeat(SAY_MAX_BYTES)}"`);
  });

  it("sends on Enter, closes on Esc, switches with Tab, and types everything else", () => {
    expect(chatBoxKey("Enter")).toBe("send");
    expect(chatBoxKey("NumpadEnter")).toBe("send");
    expect(chatBoxKey("Escape")).toBe("close");
    expect(chatBoxKey("Tab")).toBe("switch");
    // Keys that act in the game or open ours (the vote kick, the FPS counter, grenades, buying, the console, the admin
    // bar) only type: the screen asks routeKey nothing while the box is open.
    for (const code of ["KeyK", "F8", "Digit4", "KeyB", "Backquote", "F2", "KeyY", "Space"])
      expect(chatBoxKey(code), code).toBe("type");
  });
});
