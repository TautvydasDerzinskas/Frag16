import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { markLine, parseAnnouncement, STREAKS } from "./announce";

// The plugin's own words (our files, not Valve's), so a change to them shows up here.
const plugin = join(import.meta.dirname, "../../../../outpost/native");
const source = readFileSync(join(plugin, "plugins/ultimate_sounds.sma"), "utf8");
const dictionary = Object.fromEntries(
  readFileSync(join(plugin, "ultimate_sounds.txt"), "utf8")
    .split("\n")
    .flatMap((line) => {
      const m = line.match(/^(\w+) = (.*)$/);
      return m ? [[m[1]!, m[2]!]] : [];
    }),
);
const lines = (prefix: string) =>
  Object.entries(dictionary)
    .filter(([key]) => key.startsWith(prefix))
    .map(([, text]) => text);

/** Fills a format the way AMX Mod X does: %s, %d and %i in order, ^n a new line. */
const format = (template: string, ...values: (string | number)[]) => {
  let i = 0;
  return template.replace(/%[sdi]/g, () => String(values[i++])).replace(/\^n/g, "\n");
};

describe("Ultimate Sounds' announcements", () => {
  it("reads every streak level the plugin shows, with the player's name", () => {
    const levels = [...source.matchAll(/^\s*"%s: ([^"]+)",?$/gm)].map((m) => m[1]);
    expect(levels).toEqual([...STREAKS]);
    STREAKS.forEach((word, i) =>
      expect(parseAnnouncement(format(`%s: ${word}`, "Moss"))).toEqual({ kind: "streak", tier: i + 1, who: "Moss" }),
    );
    // A name with a colon of its own.
    expect(parseAnnouncement("ESL: Moss: Godlike!")).toEqual({ kind: "streak", tier: 9, who: "ESL: Moss" });
  });

  it("reads the headshot line, which only the shooter sees", () => {
    const template = source.match(/"(::HEADSHOT::[^"]+)"/)?.[1];
    expect(template).toBeDefined();
    expect(parseAnnouncement(format(template!, "Ghost"))).toEqual({ kind: "headshot", victim: "Ghost" });
  });

  it("reads each knife line: who knifed whom", () => {
    const knife = lines("KNIFE_MSG_");
    expect(knife).toHaveLength(5);
    for (const template of knife) {
      const text = format(template, "Moss", "Big Ghost");
      expect(parseAnnouncement(text), template).toEqual({
        kind: "knife",
        killer: "Moss",
        victim: "Big Ghost",
        line: text,
      });
    }
  });

  it("reads each last-player line, with the health when the server sends it", () => {
    const withHp = lines("HP_MSG_");
    const withoutHp = lines("NOHP_MSG_");
    expect([withHp.length, withoutHp.length]).toEqual([5, 5]);
    for (const template of withHp) {
      expect(parseAnnouncement(format(template, 3, 1, "Moss", 42)), template).toMatchObject({
        kind: "last",
        t: 3,
        ct: 1,
        who: "Moss",
        hp: 42,
      });
    }
    for (const template of withoutHp) {
      expect(parseAnnouncement(format(template, 1, 4, "Ghost")), template).toMatchObject({
        kind: "last",
        t: 1,
        ct: 4,
        who: "Ghost",
        hp: null,
      });
    }
    expect(parseAnnouncement("3 T vs 1 CT | It's up to Moss with 42 HP")).toMatchObject({
      line: "It's up to Moss with 42 HP",
    });
  });

  it("reads a 1 vs 1 with the Counter-Terrorist first, and its health when sent", () => {
    const [withHp, withoutHp] = [
      source.match(/"(%s \(%i hp\) vs\. %s \(%i hp\))"/)?.[1],
      source.match(/"(%s vs\. %s)"/)?.[1],
    ];
    expect(parseAnnouncement(format(withHp!, "Moss", 42, "Ghost", 73))).toEqual({
      kind: "duel",
      ct: "Moss",
      ctHp: 42,
      t: "Ghost",
      tHp: 73,
    });
    expect(parseAnnouncement(format(withoutHp!, "Moss (2)", "Ghost"))).toEqual({
      kind: "duel",
      ct: "Moss (2)",
      ctHp: null,
      t: "Ghost",
      tHp: null,
    });
  });

  it("leaves any other HUD text to the game", () => {
    for (const text of [
      "Moss: hello",
      "Moss: Multi-Kill",
      "Round 3 of 30",
      "3 T vs 1 CT | Good luck",
      "Undead Level: 3   XP: 420/600\nCurrent Health: 64",
      "::HEADSHOT::",
      "first line\nMoss vs. Ghost",
      "",
    ])
      expect(parseAnnouncement(text), JSON.stringify(text)).toBeNull();
  });

  it("marks the names and the health in a line", () => {
    expect(markLine("It's up to Moss with 42 HP", ["Moss"])).toEqual([
      { text: "It's up to " },
      { text: "Moss", name: "Moss" },
      { text: " with " },
      { text: "42 HP", hp: true },
    ]);
    // The longer name first, so "Mo" inside "Moss" isn't split out.
    expect(markLine("Moss beat Mo up close!", ["Mo", "Moss"])).toEqual([
      { text: "Moss", name: "Moss" },
      { text: " beat " },
      { text: "Mo", name: "Mo" },
      { text: " up close!" },
    ]);
    // Names are matched as they are, not as patterns.
    expect(markLine("[TAG] a.b outplayed x+y!", ["[TAG] a.b", "x+y", ""])).toEqual([
      { text: "[TAG] a.b", name: "[TAG] a.b" },
      { text: " outplayed " },
      { text: "x+y", name: "x+y" },
      { text: "!" },
    ]);
  });
});
