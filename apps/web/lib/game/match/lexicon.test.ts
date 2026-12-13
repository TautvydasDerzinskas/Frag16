import { describe, expect, it } from "vitest";
import { decodeGameText, fill, gameWords, lexicon, localise, parseResource, parseTitles, WORD_FILES } from "./lexicon";

// Made-up text in the files' formats; the game's own files stay out of the project.
const TITLES = [
  "// A comment",
  "$position -1 0.65",
  "$effect 2",
  "",
  "Hello_There",
  "{",
  "Hello there!",
  "}",
  "",
  "Two_Lines",
  "{",
  "\\yFirst line\\w",
  "",
  "1. \"Second\"",
  "}",
].join("\r\n");

const RESOURCE = [
  '"lang"',
  "{",
  '"Language" "English"',
  '"Tokens"',
  "{",
  '"Hello_There"\t\t"Not this one"',
  '"Say_All"\t\t\t"\u0002%s1 :  %s2"',
  '"Quoted"\t\t"She said \\"hi\\"\\nThen left"',
  "// \"Commented\" \"out\"",
  "}",
  "}",
].join("\r\n");

const utf16 = (text: string) => {
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes.set([0xff, 0xfe]);
  for (let i = 0; i < text.length; i++) new DataView(bytes.buffer).setUint16(2 + i * 2, text.charCodeAt(i), true);
  return bytes;
};

describe("the game's words", () => {
  it("reads titles.txt: a name, then its text between braces", () => {
    const words = parseTitles(TITLES);
    expect(words.get("hello_there")).toBe("Hello there!");
    expect(words.get("two_lines")).toBe('\\yFirst line\\w\n\n1. "Second"');
    expect(words.size).toBe(2);
  });

  it("reads a resource file's pairs, with its escapes and colour codes", () => {
    const words = parseResource(RESOURCE);
    expect(words.get("say_all")).toBe("\u0002%s1 :  %s2");
    expect(words.get("quoted")).toBe('She said "hi"\nThen left');
    expect(words.has("commented")).toBe(false);
  });

  it("decodes the resource files' UTF-16 and titles.txt's plain bytes", () => {
    expect(decodeGameText(utf16('"Tokens"'))).toBe('"Tokens"');
    expect(decodeGameText(new TextEncoder().encode("Hi"))).toBe("Hi");
  });

  it("looks tokens up in titles.txt first, then the resource file, in any case", () => {
    const words = lexicon(parseTitles(TITLES), parseResource(RESOURCE));
    expect(words.word("#HELLO_THERE")).toBe("Hello there!");
    expect(words.word("say_all")).toBe("\u0002%s1 :  %s2");
    expect(words.word("#Missing")).toBeUndefined();
    expect(localise(words, "#Missing")).toBe("#Missing");
    expect(localise(words, "Plain text")).toBe("Plain text");
  });

  it("fills numbered and plain arguments, turning tokens among them into words", () => {
    const words = lexicon(parseTitles(TITLES));
    expect(fill(words, "%s1 (RADIO): %s2", ["Moss", "#Hello_There"])).toBe("Moss (RADIO): Hello there!");
    expect(fill(words, "%s2 then %s1", ["a", "b"])).toBe("b then a");
    expect(fill(words, "%s attacked %s", ["Moss"])).toBe("Moss attacked ");
  });

  it("reads both files from the game, and goes on without one it can't read", () => {
    const files: Record<string, Uint8Array> = { [WORD_FILES[1]]: utf16(RESOURCE) };
    const words = gameWords((path) => {
      const file = files[path];
      if (!file) throw new Error(`No ${path}`);
      return file;
    });
    expect(words.word("#Hello_There")).toBe("Not this one");
    expect(words.word("#Say_All")).toBe("\u0002%s1 :  %s2");
  });
});
