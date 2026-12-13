// The game's own words for its localisation tokens ("#Fire_in_the_hole", "#Cstrike_Chat_All"), read from the game
// files the client already has: titles.txt and resource/cstrike_english.txt. Chat and radio lines then read as the
// game would write them, without any of the game's text in this project. Pure, so each format is tested.

export type Lexicon = {
  /** The words for a token, with or without its "#"; undefined if the game files lack it. */
  word(token: string): string | undefined;
};

/** titles.txt: a name on its own line, then its text between lines holding only "{" and "}". */
export function parseTitles(text: string): Map<string, string> {
  const words = new Map<string, string>();
  const lines = text.replace(/\r/g, "").split("\n");
  let name: string | null = null;
  let body: string[] | null = null;
  for (const line of lines) {
    const bare = line.trim();
    if (body) {
      if (bare === "}") {
        if (name) words.set(name.toLowerCase(), body.join("\n"));
        body = null;
        name = null;
      } else body.push(line);
    } else if (bare === "{") body = [];
    else if (bare && !bare.startsWith("//") && !bare.startsWith("$")) name = bare;
  }
  return words;
}

const ESCAPE: Record<string, string> = { n: "\n", t: "\t", '"': '"', "\\": "\\" };

/** A resource file's "Key" "Value" pairs (Valve's KeyValues, as the game's localisation files hold them). */
export function parseResource(text: string): Map<string, string> {
  const words = new Map<string, string>();
  for (const m of text.matchAll(/^[ \t]*"([^"\r\n]+)"[ \t]+"((?:[^"\\\r\n]|\\.)*)"/gm)) {
    words.set(
      m[1]!.toLowerCase(),
      m[2]!.replace(/\\(.)/g, (all, c: string) => ESCAPE[c] ?? all),
    );
  }
  return words;
}

/** Game text files: UTF-16 with a byte-order mark (the resource files), else UTF-8. */
export function decodeGameText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  return new TextDecoder().decode(bytes);
}

/** Looks a token up in each table in turn, as the client does: titles.txt first, then the resource file. */
export function lexicon(...tables: ReadonlyMap<string, string>[]): Lexicon {
  return {
    word(token) {
      const key = (token.startsWith("#") ? token.slice(1) : token).toLowerCase();
      for (const table of tables) {
        const found = table.get(key);
        if (found !== undefined) return found;
      }
      return undefined;
    },
  };
}

export const NO_WORDS: Lexicon = { word: () => undefined };

/** A token's words, or the text itself when it isn't a token the game files know. */
export const localise = (words: Lexicon, text: string): string =>
  text.startsWith("#") ? (words.word(text) ?? text) : text;

/**
 * Puts arguments into a game template: "%s1" to "%s4" by number (the resource files), then each plain "%s" in turn
 * (titles.txt and plugins). Arguments that are tokens themselves ("#Fire_in_the_hole") become their words.
 */
export function fill(words: Lexicon, template: string, args: readonly string[]): string {
  const values = args.map((a) => localise(words, a));
  let next = 0;
  return template.replace(
    /%s([1-4])?/g,
    (_, n: string | undefined) => (n ? values[Number(n) - 1] : values[next++]) ?? "",
  );
}

/** The game files the words come from, under the game root. */
export const WORD_FILES = ["cstrike/titles.txt", "cstrike/resource/cstrike_english.txt"] as const;

/** The game's words from its files; a file that can't be read just adds none. */
export function gameWords(read: (path: string) => Uint8Array): Lexicon {
  const load = (path: string, parse: (text: string) => Map<string, string>) => {
    try {
      return parse(decodeGameText(read(path)));
    } catch {
      return new Map<string, string>();
    }
  };
  return lexicon(load(WORD_FILES[0], parseTitles), load(WORD_FILES[1], parseResource));
}
