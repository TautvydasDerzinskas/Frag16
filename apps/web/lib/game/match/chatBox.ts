// Our chat box: Y says to everyone and U to the team, typed in a box under our chat lines (Chat.tsx), in place of the
// game's own "say:" line, which it drew small and faint at the top of the screen. Pure: the screen asks chatBoxKey
// what a key does while the box is open, and sends what sayCommand gives it.

export type ChatAudience = "all" | "team";

/** The most bytes a line may take: the game's own chat stops there, and the server cuts anything longer. */
export const SAY_MAX_BYTES = 127;

const bytes = new TextEncoder();

/** The text cut to fit SAY_MAX_BYTES of UTF-8, never inside a character. */
export function fitSay(text: string): string {
  if (bytes.encode(text).length <= SAY_MAX_BYTES) return text;
  let fitted = "";
  let size = 0;
  for (const char of text) {
    size += bytes.encode(char).length;
    if (size > SAY_MAX_BYTES) break;
    fitted += char;
  }
  return fitted;
}

// Control characters: a line break would end the console command, and 1–4 are the game's chat colours.
// oxlint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL = /[\u0000-\u001f\u007f]/g;

/**
 * The console command that says the text: `say "…"`, or `say_team "…"`, with the text as one quoted argument (its
 * double quotes become single ones, which can't end it). Null for a line with nothing to say.
 */
export function sayCommand(text: string, audience: ChatAudience): string | null {
  const said = fitSay(text.replace(CONTROL, " ").replaceAll('"', "'").trim());
  if (!said) return null;
  return `${audience === "team" ? "say_team" : "say"} "${said}"`;
}

/** What a key press does while the box is open: anything else types in it, and never reaches the game. */
export type ChatBoxAction = "send" | "close" | "switch" | "type";

export function chatBoxKey(code: string): ChatBoxAction {
  if (code === "Enter" || code === "NumpadEnter") return "send";
  if (code === "Escape") return "close";
  // Tab switches between everyone and the team, and never moves the focus out of the box.
  if (code === "Tab") return "switch";
  return "type";
}
