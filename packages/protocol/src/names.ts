import { LIMITS } from "./limits";

/**
 * In-game nick rules. GoldSrc keeps names in a 256-byte userinfo string and old plugins
 * mis-handle `%`, `"`, `\` and `;`, so nicks are printable ASCII from a safe set, with single
 * inner spaces. Case-insensitively unique across accounts.
 */
const NICK_CHARS = /^[A-Za-z0-9 _.\-[\]()!*|~^:=+]+$/;
const RESERVED = /^(guest|player|admin|console|server|frag16|unnamed)/i;

export type NickCheck = { ok: true; nick: string } | { ok: false; error: string };

export function checkNick(input: string): NickCheck {
  const check = checkPlayerName(input);
  if (check.ok && RESERVED.test(check.nick)) return { ok: false, error: "That name is reserved." };
  return check;
}

/**
 * An in-game name typed where there are no accounts (Frag16 Server's play page): the nick rules without the reserved
 * words, so a guest name stays a valid name.
 */
export function checkPlayerName(input: string): NickCheck {
  const nick = input.trim();
  if (nick.length < LIMITS.nickMin || nick.length > LIMITS.nickMax)
    return { ok: false, error: `Use ${LIMITS.nickMin}–${LIMITS.nickMax} characters.` };
  if (!NICK_CHARS.test(nick))
    return { ok: false, error: "Use letters, digits, spaces and _ . - [ ] ( ) ! * | ~ ^ : = + only." };
  if (/ {2}/.test(nick)) return { ok: false, error: "No double spaces." };
  return { ok: true, nick };
}

/** Name for players who are not logged in: Guest1000–Guest9999. */
export function guestNick(random: () => number = Math.random): string {
  return `Guest${1000 + Math.floor(random() * 9000)}`;
}
