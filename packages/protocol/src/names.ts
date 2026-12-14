/** An in-game name's length, in characters. */
const NAME_MIN = 3;
const NAME_MAX = 24;

/**
 * In-game name rules. GoldSrc keeps names in a 256-byte userinfo string and old plugins mis-handle `%`, `"`, `\` and
 * `;`, so names are printable ASCII from a safe set, with single inner spaces.
 */
const NAME_CHARS = /^[A-Za-z0-9 _.\-[\]()!*|~^:=+]+$/;

export type NameCheck = { ok: true; nick: string } | { ok: false; error: string };

/** A name a player typed (Frag16 Server's play page), trimmed, or why it won't do. */
export function checkPlayerName(input: string): NameCheck {
  const nick = input.trim();
  if (nick.length < NAME_MIN || nick.length > NAME_MAX)
    return { ok: false, error: `Use ${NAME_MIN}–${NAME_MAX} characters.` };
  if (!NAME_CHARS.test(nick))
    return { ok: false, error: "Use letters, digits, spaces and _ . - [ ] ( ) ! * | ~ ^ : = + only." };
  if (/ {2}/.test(nick)) return { ok: false, error: "No double spaces." };
  return { ok: true, nick };
}

/** A name for a player who hasn't picked one: Guest1000–Guest9999. */
export function guestNick(random: () => number = Math.random): string {
  return `Guest${1000 + Math.floor(random() * 9000)}`;
}
